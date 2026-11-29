import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiManagementPage } from '../src/pages/AiManagementPage';

const dashboard = (credential: { source: string; configured: boolean; editable: boolean }, scope = 'platform') => ({
  scope,
  gymAiEnabled: true,
  provider: {
    id: 'p1', gymId: null, name: 'iAPI', baseUrl: 'https://route.example/v1', enabled: true, activeModel: 'Hermes', previousWorkingModel: null,
    fallbackModels: ['backup'], pinned: false, manualModels: ['Hermes'], timeoutMs: 45000, maxRetries: 1,
    discovery: { enabled: true, supported: true, lastRunAt: '2026-11-28T15:00:00Z', lastError: null },
    policy: { autoActivate: false, preferredModels: [], rollbackAfterFailures: 3 },
    health: { status: 'healthy', lastCheckAt: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0 },
    limits: { dailyRequests: 5000, perMemberDailyRequests: 60, maxTokensPerRequest: 1200 },
    credential,
  },
  models: [{ id: 'm1', modelId: 'Hermes', source: 'discovered', available: true, metadata: { context_length: 1000000 }, lastTestOk: true, lastSeenAt: '' }],
  usage: { requests: 3, failures: 1, cachedHits: 0, fallbackUses: 1, averageLatencyMs: 3200, tokens: { prompt: 600, completion: 20, total: 620, reported: 1 }, lastSuccessAt: null, byFeature: { chat: 3 }, servedModels: { 'beam-free': 2 } },
  recentErrors: [{ id: 'e1', feature: 'chat', requestedModel: 'Hermes', status: 404, error: 'model_not_found', at: '2026-11-28T15:00:00Z' }],
  events: [{ id: 'v1', type: 'activated', modelId: 'Hermes', detail: 'Activated Hermes after a verified test request.', at: '2026-11-28T15:00:00Z' }],
  notifications: [],
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AI Management page', () => {
  it('shows status, models, usage, history and errors; the env-managed key has no input', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ success: true, data: dashboard({ source: 'server-env', configured: true, editable: false }) }));
    render(<AiManagementPage role="SUPER_ADMIN" />);
    expect(await screen.findByText(/managed by the server environment \(never shown or editable here\)/)).toBeTruthy();
    expect(screen.queryByPlaceholderText(/New API key/)).toBeNull();
    expect(screen.getByText('Activated Hermes after a verified test request.')).toBeTruthy();
    expect(screen.getByText('model_not_found')).toBeTruthy();
    expect(screen.getByText(/beam-free ×2/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Test connection' })).toBeTruthy();
  });

  it('offers a write-only (password) key field for encrypted gym providers', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ success: true, data: dashboard({ source: 'encrypted', configured: true, editable: true }, 'gym') }));
    render(<AiManagementPage role="GYM_ADMIN" />);
    const input = (await screen.findByPlaceholderText('New API key (write-only)')) as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(input.value).toBe('');
  });

  it('gym admins can test the platform provider but not change it', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ success: true, data: dashboard({ source: 'server-env', configured: true, editable: false }) }));
    render(<AiManagementPage role="GYM_ADMIN" />);
    expect(((await screen.findByRole('button', { name: 'Test connection' })) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Run health check' }) as HTMLButtonElement).disabled).toBe(false);
    for (const b of screen.queryAllByRole('button', { name: 'Activate' })) expect((b as HTMLButtonElement).disabled).toBe(true);
  });
});
