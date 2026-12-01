package server

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/bhr-tools/kit/httpx"
)

// Command-line logins: `focus login` trades the password for a lasting
// token named after the machine (POST /api/cli-token); the web app lists
// them and signs one out (⋯ → Command-line logins). A new password does not
// sign them out.

// handleListLogins lists the command-line logins.
func (s *Server) handleListLogins(w http.ResponseWriter, r *http.Request) {
	tokens, err := s.auth.AppTokens()
	if err != nil {
		serverError(w, err)
		return
	}
	list := tokens[:0]
	for _, t := range tokens {
		if t.Scope == scopeCLI {
			list = append(list, t)
		}
	}
	writeJSON(w, list)
}

func (s *Server) handleDeleteLogin(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		http.Error(w, "Unknown login", http.StatusBadRequest)
		return
	}
	if err := s.auth.DeleteAppToken(id); err != nil && !errors.Is(err, httpx.ErrNotFound) {
		serverError(w, err)
		return
	}
	writeJSON(w, map[string]bool{"ok": true})
}

// handleCLIToken gives `focus login` a lasting token, named after the machine.
func (s *Server) handleCLIToken(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Name string `json:"name"`
	}
	if !decodeJSON(w, r, &req) {
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" || len(name) > 60 {
		name = "Command line"
	}
	token, err := s.auth.CreateAppToken(name, scopeCLI)
	if err != nil {
		serverError(w, err)
		return
	}
	writeJSON(w, map[string]string{"token": token})
}
