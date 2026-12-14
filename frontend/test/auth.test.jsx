// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AuthGate from '../src/components/layout/AuthGate.jsx';
import { getToken, saveToken } from '../src/api/client.js';

const gate = () => render(<AuthGate>{logout => <button onClick={logout}>Private workspace: sign out</button>}</AuthGate>);
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

it('hides the workspace until login and sends the session only in the API authorization header', async () => {
  const expiresAt = Date.now() + 60000;
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ token: 'fixture', expiresAt }))
    .mockResolvedValueOnce(Response.json({ signedOut: true })));
  gate();
  expect(screen.queryByText(/Private workspace/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'reviewer' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test input' } });
  fireEvent.click(screen.getByText('Sign in'));
  fireEvent.click(await screen.findByText(/Private workspace/));
  await screen.findByText('Sign in');
  expect(fetch.mock.calls[0][1].headers.Authorization).toBeUndefined();
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer fixture');
  expect(getToken()).toBeNull();
});

it('rechecks a saved session before showing any protected deep link', async () => {
  saveToken('expired-fixture');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Sign in' }, { status: 401 })));
  gate();
  expect(screen.queryByText(/Private workspace/)).toBeNull();
  await screen.findByText('Sign in');
  expect(getToken()).toBeNull();
});

it('opens the live workspace without submitting credentials', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    token: 'temporary-visitor', expiresAt: Date.now() + 60000,
  })));
  gate();
  fireEvent.click(screen.getByRole('button', { name: 'Try Live Demo' }));
  await screen.findByText(/Private workspace/);
  expect(fetch.mock.calls[0][0]).toMatch(/\/auth\/demo$/);
  expect(fetch.mock.calls[0][1].body).toBeUndefined();
  expect(getToken()).toBe('temporary-visitor');
});
