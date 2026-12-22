import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

it('renders the staging workspace without contacting a provider', async () => {
  const network = vi.fn();
  vi.stubGlobal('fetch', network);
  vi.stubGlobal('navigator', { platform: 'Linux' });
  try {
    const { default: App } = await import('../App');
    const html = renderToStaticMarkup(<App />);
    for (const label of ['GitLift', 'Files', 'Changes', 'Upload files', 'Open from GitHub', 'Open from GitLab', 'Open from Codeberg']) {
      expect(html).toContain(label);
    }
    expect(network).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
