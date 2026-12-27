// MAXNET Router OS — daypart_ca
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"math/big"
	"net"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	daypartCACertPath = "/etc/maxnet_daypart_ca.crt"
	daypartCAKeyPath  = "/etc/maxnet_daypart_ca.key"
	daypartMaxCerts   = 128
)

type daypartCertAuthority struct {
	mu       sync.RWMutex
	caCert   *x509.Certificate
	caKey    *ecdsa.PrivateKey
	caPEM    []byte
	leafKey  *ecdsa.PrivateKey
	leafMap  map[string]*cachedLeafCert
	certPath string
	keyPath  string
}

type cachedLeafCert struct {
	cert      *tls.Certificate
	expiresAt time.Time
}

var daypartCA = &daypartCertAuthority{
	leafMap:  make(map[string]*cachedLeafCert),
	certPath: daypartCACertPath,
	keyPath:  daypartCAKeyPath,
}

func (a *daypartCertAuthority) ready() bool {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return a.caCert != nil && a.caKey != nil && len(a.caPEM) > 0
}

func (a *daypartCertAuthority) publicPEM() []byte {
	a.mu.RLock()
	defer a.mu.RUnlock()
	if len(a.caPEM) == 0 {
		return nil
	}
	cp := make([]byte, len(a.caPEM))
	copy(cp, a.caPEM)
	return cp
}

func (a *daypartCertAuthority) ensureInitialized() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.caCert != nil && a.caKey != nil && a.leafKey != nil {
		return nil
	}
	if a.leafKey == nil {
		lk, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			return err
		}
		a.leafKey = lk
	}
	// Load existing CA from disk if present and valid.
	if certPEM, err := os.ReadFile(a.certPath); err == nil {
		if keyPEM, kerr := os.ReadFile(a.keyPath); kerr == nil {
			if c, k, perr := parseCAPair(certPEM, keyPEM); perr == nil && time.Now().Before(c.NotAfter.Add(-24*time.Hour)) {
				a.caCert = c
				a.caKey = k
				a.caPEM = certPEM
				return nil
			}
		}
	}
	// Generate a dedicated block-page-only local CA (ECDSA P-256, 5-year validity, pathlen:0).
	caKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	if err != nil {
		return err
	}
	now := time.Now().Add(-24 * time.Hour)
	tpl := &x509.Certificate{
		SerialNumber: serial,
		Subject: pkix.Name{
			CommonName:   "MAXNET Local Block Page CA",
			Organization: []string{"MAXNET Gateway"},
		},
		NotBefore:             now,
		NotAfter:              now.AddDate(5, 0, 0),
		KeyUsage:              x509.KeyUsageCertSign | x509.KeyUsageCRLSign | x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		IsCA:                  true,
		MaxPathLen:            0,
		MaxPathLenZero:        true,
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, tpl, &caKey.PublicKey, caKey)
	if err != nil {
		return err
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		return err
	}
	keyDER, err := x509.MarshalECPrivateKey(caKey)
	if err != nil {
		return err
	}
	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPEM := pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: keyDER})

	tmpCert := a.certPath + ".tmp"
	tmpKey := a.keyPath + ".tmp"
	if err := os.WriteFile(tmpKey, keyPEM, 0600); err != nil {
		return err
	}
	if err := os.Rename(tmpKey, a.keyPath); err != nil {
		return err
	}
	if err := os.WriteFile(tmpCert, certPEM, 0644); err != nil {
		return err
	}
	if err := os.Rename(tmpCert, a.certPath); err != nil {
		return err
	}
	a.caCert = parsed
	a.caKey = caKey
	a.caPEM = certPEM
	a.leafMap = make(map[string]*cachedLeafCert)
	return nil
}

func parseCAPair(certPEM, keyPEM []byte) (*x509.Certificate, *ecdsa.PrivateKey, error) {
	cb, _ := pem.Decode(certPEM)
	if cb == nil {
		return nil, nil, fmt.Errorf("invalid ca cert pem")
	}
	cert, err := x509.ParseCertificate(cb.Bytes)
	if err != nil {
		return nil, nil, err
	}
	kb, _ := pem.Decode(keyPEM)
	if kb == nil {
		return nil, nil, fmt.Errorf("invalid ca key pem")
	}
	key, err := x509.ParseECPrivateKey(kb.Bytes)
	if err != nil {
		return nil, nil, err
	}
	return cert, key, nil
}

// signBlockedLeafCert creates/caches a short-lived leaf TLS cert ONLY for an actively blocked domain.
func (a *daypartCertAuthority) signBlockedLeafCert(domain string) (*tls.Certificate, error) {
	dom := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(domain), "."))
	if dom == "" || net.ParseIP(dom) != nil {
		return nil, fmt.Errorf("invalid domain")
	}
	base := strings.TrimPrefix(dom, "www.")
	if err := a.ensureInitialized(); err != nil {
		return nil, err
	}
	now := time.Now()
	a.mu.RLock()
	if hit, ok := a.leafMap[base]; ok && now.Before(hit.expiresAt.Add(-time.Hour)) {
		c := hit.cert
		a.mu.RUnlock()
		return c, nil
	}
	caCert := a.caCert
	caKey := a.caKey
	leafKey := a.leafKey
	a.mu.RUnlock()

	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	if err != nil {
		return nil, err
	}
	dnsNames := []string{base}
	if base != dom {
		dnsNames = append(dnsNames, dom)
	}
	if !strings.HasPrefix(dom, "*.") {
		dnsNames = append(dnsNames, "www."+base, "*."+base)
	}
	exp := now.Add(48 * time.Hour)
	tpl := &x509.Certificate{
		SerialNumber: serial,
		Subject: pkix.Name{
			CommonName:   base,
			Organization: []string{"MAXNET Day Parting Block Page"},
		},
		DNSNames:    dnsNames,
		NotBefore:   now.Add(-1 * time.Hour),
		NotAfter:    exp,
		KeyUsage:    x509.KeyUsageDigitalSignature,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, tpl, caCert, &leafKey.PublicKey, caKey)
	if err != nil {
		return nil, err
	}
	tlsCert := &tls.Certificate{
		Certificate: [][]byte{der, caCert.Raw},
		PrivateKey:  leafKey,
	}

	a.mu.Lock()
	if len(a.leafMap) >= daypartMaxCerts {
		// 1. Evict expired leaf certs first.
		for k, v := range a.leafMap {
			if now.After(v.expiresAt) {
				delete(a.leafMap, k)
			}
		}
		// 2. If still at capacity, evict oldest expiresAt entries down to half capacity.
		if len(a.leafMap) >= daypartMaxCerts {
			type leafAge struct {
				k   string
				exp time.Time
			}
			ages := make([]leafAge, 0, len(a.leafMap))
			for k, v := range a.leafMap {
				ages = append(ages, leafAge{k: k, exp: v.expiresAt})
			}
			sort.Slice(ages, func(i, j int) bool { return ages[i].exp.Before(ages[j].exp) })
			target := daypartMaxCerts / 2
			for i := 0; i < len(ages) && len(a.leafMap) > target; i++ {
				delete(a.leafMap, ages[i].k)
			}
		}
	}
	a.leafMap[base] = &cachedLeafCert{cert: tlsCert, expiresAt: exp}
	a.mu.Unlock()
	return tlsCert, nil
}

func isLocalLANClientIP(ipStr string) bool {
	p := net.ParseIP(strings.TrimSpace(ipStr))
	if p == nil {
		return false
	}
	return p.IsLoopback() || p.IsPrivate() || p.IsLinkLocalUnicast()
}

func serveDaypartCACert(w http.ResponseWriter, r *http.Request) {
	if !isLocalLANClientIP(clientHostOnly(r.RemoteAddr)) {
		http.Error(w, "LAN access only", http.StatusForbidden)
		return
	}
	if err := daypartCA.ensureInitialized(); err != nil {
		http.Error(w, "CA unavailable", http.StatusInternalServerError)
		return
	}
	pemBytes := daypartCA.publicPEM()
	if len(pemBytes) == 0 {
		http.Error(w, "CA unavailable", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/x-x509-ca-cert")
	w.Header().Set("Content-Disposition", `attachment; filename="maxnet-block-ca.crt"`)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(pemBytes)
}
