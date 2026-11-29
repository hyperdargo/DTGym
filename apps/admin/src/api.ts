import { createApi } from '@gym/ui-core';

export const api = createApi(import.meta.env.VITE_API_BASE ?? '', 'gym.admin.session');
export interface Me { id: string; name: string; email: string; role: string; gymId: string }
