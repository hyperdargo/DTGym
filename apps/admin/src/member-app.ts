import { api } from './api';

/** Opens the main site signed in as the same person, so staff can log their own workouts. */
export function openMemberApp(path = '/'): void {
  const token = api.token();
  if (token) {
    try { window.sessionStorage.setItem('gym.session', token); } catch { /* the site will ask to sign in */ }
  }
  window.location.assign(path);
}
