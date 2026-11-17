import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExportError, exportToPdf } from './export-client';

const ENV = 'NEXT_PUBLIC_EXPORT_SERVICE_URL';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('postExport', () => {
  it('throws ExportError (not SyntaxError) for a non-JSON 502 page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>Bad Gateway</html>', {
          status: 502,
          headers: { 'content-type': 'text/html' },
        }),
      ),
    );
    await expect(exportToPdf('x')).rejects.toMatchObject({
      name: 'ExportError',
      code: 'HTTP_ERROR',
    });
  });

  it('reports malformed JSON as INVALID_RESPONSE', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response('{oops', { headers: { 'content-type': 'application/json' } }),
        ),
    );
    await expect(exportToPdf('x')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('surfaces Worker-reported errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { success: false, error: { message: 'bad latex', code: 'INVALID_LATEX' } },
            { status: 400 },
          ),
        ),
    );
    await expect(exportToPdf('x')).rejects.toMatchObject({
      message: 'bad latex',
      code: 'INVALID_LATEX',
    });
  });

  it('maps a non-2xx JSON body without the Worker shape to HTTP_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, { status: 500 })));
    await expect(exportToPdf('x')).rejects.toMatchObject({
      name: 'ExportError',
      code: 'HTTP_ERROR',
    });
  });

  it('maps a 200 JSON body without success:true to HTTP_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ message: 'x' }, { status: 200 })),
    );
    await expect(exportToPdf('x')).rejects.toMatchObject({
      name: 'ExportError',
      code: 'HTTP_ERROR',
    });
  });

  it('passes an abort signal and returns data on success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true, data: { key: 'k' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(exportToPdf('x')).resolves.toEqual({ key: 'k' });
    expect(fetchMock.mock.calls[0]?.[1].signal).toBeInstanceOf(AbortSignal);
  });

  it('maps a timeout abort to TIMEOUT', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError')),
    );
    await expect(exportToPdf('x')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('refuses the localhost fallback in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv(ENV, '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const err = await exportToPdf('x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExportError);
    expect((err as ExportError).code).toBe('CONFIG_ERROR');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uses the configured URL in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv(ENV, 'https://exports.example.test');
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} }));
    vi.stubGlobal('fetch', fetchMock);
    await exportToPdf('x');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://exports.example.test/export/pdf');
  });
});
