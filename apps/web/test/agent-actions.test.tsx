// Coach agent changes: each item has Apply / No thanks / Undo against /api/coach/actions/:id/*,
// destructive changes ask with a stronger button, and the coach log lists what happened.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AgentActionView } from '../src/api';
import { CoachActionLog } from '../src/components/AgentActions';
import { ChatActionView } from '../src/components/ChatActionView';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const item = (over: Partial<AgentActionView> = {}): AgentActionView => ({
  id: 'a1', tool: 'log_water', summary: 'Log 500 ml of water', effect: 'write', status: 'proposed', autoApplied: false, canUndo: false,
  error: null, createdAt: '2026-11-30T09:00:00Z', decidedAt: null, actorId: 'm', subjectId: 'm', ...over,
});

function mockFetch(reply: (url: string) => unknown) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
    new Response(JSON.stringify({ success: true, data: reply(String(input)) }), { status: 200, headers: { 'content-type': 'application/json' } }));
}

describe('coach change card', () => {
  it('Apply then Undo call the action routes and show the new state', async () => {
    const fetch = mockFetch((url) => (url.endsWith('/apply') ? item({ status: 'applied', canUndo: true }) : item({ status: 'undone' })));
    render(<MemoryRouter><ChatActionView action={{ type: 'agent_actions', items: [item()] }} /></MemoryRouter>);
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(screen.getByText('Done')).toBeTruthy());
    expect(String(fetch.mock.calls[0]?.[0])).toContain('/api/coach/actions/a1/apply');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByText('Undone')).toBeTruthy());
    expect(String(fetch.mock.calls[1]?.[0])).toContain('/api/coach/actions/a1/undo');
  });

  it('No thanks declines; a destructive change asks "Yes, do it"; applied-by-chat shows Undo', async () => {
    const fetch = mockFetch(() => item({ status: 'rejected' }));
    render(<MemoryRouter><ChatActionView action={{ type: 'agent_actions', items: [item(), item({ id: 'a2', effect: 'destructive', summary: 'Turn off the food log' })] }} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Yes, do it' })).toBeTruthy();
    await userEvent.click(screen.getAllByRole('button', { name: 'No thanks' })[0]!);
    await waitFor(() => expect(screen.getByText('Declined')).toBeTruthy());
    expect(String(fetch.mock.calls[0]?.[0])).toContain('/api/coach/actions/a1/reject');
    cleanup();
    render(<MemoryRouter><ChatActionView action={{ type: 'agent_actions', items: [item({ status: 'applied', canUndo: true, autoApplied: true })] }} /></MemoryRouter>);
    expect(screen.getByText('Done (auto)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('a card answered later in chat no longer offers Apply', () => {
    render(<MemoryRouter><ChatActionView action={{ type: 'agent_actions', items: [item()] }} answeredLater /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(screen.getByText('Answered below.')).toBeTruthy();
  });

  it('the coach log lists changes and toggles auto-apply', async () => {
    mockFetch(() => [item({ status: 'applied', canUndo: true }), item({ id: 'a2', summary: 'Schedule: Monday rest day', status: 'undone' })]);
    const onAutoApply = vi.fn();
    render(<MemoryRouter><CoachActionLog autoApply={false} onAutoApply={onAutoApply} /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Schedule: Monday rest day')).toBeTruthy());
    await userEvent.click(screen.getByRole('checkbox'));
    expect(onAutoApply).toHaveBeenCalledWith(true);
  });
});
