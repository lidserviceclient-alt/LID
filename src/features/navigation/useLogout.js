import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { logout } from '@/services/authService.js';

/** Déconnexion partagée (profil desktop, tiroir mobile) : « retour » ne ramène pas sur une page protégée. */
export function useLogout() {
  const navigate = useNavigate();
  return useCallback(async () => {
    await logout();
    navigate('/', { replace: true });
  }, [navigate]);
}
