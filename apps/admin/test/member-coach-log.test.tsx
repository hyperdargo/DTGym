// Trainers see a member's dated schedule changes and the AI coach's log for that member.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemberScheduleChanges } from '../src/pages/MemberScheduleChanges';

let urls: string[] = [];
beforeEach(() => {
  urls = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    const data = url.endsWith('/coach-actions')
      ? [
        { id: 'a1', tool: 'change_schedule', summary: 'Schedule: Mon 30 Nov rest day', status: 'applied', autoApplied: false, actorId: 'm1', createdAt: '2026-11-30T09:00:00Z' },
        { id: 'a2', tool: 'edit_member_plan_day', summary: 'Member plan, Wednesday: rest day', status: 'proposed', autoApplied: false, actorId: 't1', createdAt: '2026-11-30T10:00:00Z' },
      ]
      : [];
    return Response.json({ success: true, data });
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('member coach log', () => {
  it('lists what the coach changed, its status and who asked', async () => {
    render(<MemberScheduleChanges memberId="m1" name="Demo Member" onClose={() => undefined} />);
    await waitFor(() => expect(screen.getByText('Schedule: Mon 30 Nov rest day')).toBeTruthy());
    expect(urls.some((u) => u.includes('/api/members/m1/coach-actions'))).toBe(true);
    expect(screen.getByText('Applied')).toBeTruthy();
    expect(screen.getByText('Waiting for them')).toBeTruthy();
    expect(screen.getByText('Member')).toBeTruthy();
    expect(screen.getByText('Staff')).toBeTruthy();
  });
});
