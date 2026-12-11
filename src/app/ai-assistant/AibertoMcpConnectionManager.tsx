/**
 * AibertoMcpConnectionManager — Local-First MCP client connections in AI & MCP settings.
 * Location: src/app/ai-assistant/AibertoMcpConnectionManager.tsx
 *
 * Config present ≠ live connected. Tokens shown once. Unknown clients get manual config.
 */
import { useEffect, useState } from 'react';
import { Copy, Plugs, Plus, Trash, Prohibit, CheckCircle } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/button';
import { Input } from '../../shared/ui/input';
import { Label } from '../../shared/ui/label';
import {
  createAibertoMcpConnection,
  fetchAibertoMcpConnections,
  fetchAibertoMcpStatus,
  patchAibertoMcpConnection,
  revokeAibertoMcpConnection,
  testAibertoMcpConnection,
  type AibertoMcpConnectionDto,
} from '../../infrastructure/ai/aiberto-mcp-service';

export function AibertoMcpConnectionManager() {
  const [connections, setConnections] = useState<AibertoMcpConnectionDto[]>([]);
  const [statusLine, setStatusLine] = useState('Lade…');
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState('Cursor');
  const [newClient, setNewClient] = useState('cursor');
  const [mode, setMode] = useState<'read' | 'write'>('read');
  const [lastToken, setLastToken] = useState<string | null>(null);
  const [manualSnippet, setManualSnippet] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const [st, list] = await Promise.all([
      fetchAibertoMcpStatus(),
      fetchAibertoMcpConnections(),
    ]);
    if (st.status === 'ok') {
      setStatusLine(
        `Lokales MCP HTTP: ${st.localHttpEnabled ? 'an' : 'aus'} · Verbindungen: ${st.connectionCount} · aktive externe Ops: ${st.activeExternalOps}`,
      );
    } else {
      setStatusLine(st.message);
    }
    if (list.status === 'ok') setConnections(list.connections);
    else setError(list.message);
  }

  useEffect(() => {
    void reload();
  }, []);

  async function onCreate() {
    setBusy(true);
    setError(null);
    setLastToken(null);
    const created = await createAibertoMcpConnection({
      displayName: newName,
      claimedClientType: newClient,
      transport: 'streamable-http',
      mode,
    });
    setBusy(false);
    if (created.status !== 'ok') {
      setError(created.message);
      return;
    }
    setLastToken(created.token);
    setManualSnippet(JSON.stringify(created.manualConfig, null, 2));
    await reload();
  }

  return (
    <section
      className="space-y-3 rounded-lg border border-border p-3"
      data-aiberto-mcp-connection-manager
      aria-label="MCP Connection Manager"
    >
      <div className="flex items-center gap-2">
        <Plugs size={18} weight="regular" aria-hidden className="text-primary" />
        <h3 className="text-sm font-semibold">MCP Connection Manager</h3>
      </div>
      <p className="text-xs text-muted-foreground">{statusLine}</p>
      <p className="text-xs text-muted-foreground">
        Local-First: Streamable HTTP auf 127.0.0.1 und stdio-Launcher nutzen dieselbe Tool-Registry
        wie Aiberto. Cloud-Remote ist standardmäßig aus. Eine gespeicherte Konfiguration bedeutet
        nicht, dass der Client gerade verbunden ist.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label htmlFor="mcp-name">Anzeigename</Label>
          <Input
            id="mcp-name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="mt-1 min-h-11"
          />
        </div>
        <div>
          <Label htmlFor="mcp-client">Behaupteter Client-Typ</Label>
          <Input
            id="mcp-client"
            value={newClient}
            onChange={(e) => setNewClient(e.target.value)}
            className="mt-1 min-h-11"
            aria-describedby="mcp-client-hint"
          />
          <p id="mcp-client-hint" className="mt-1 text-[11px] text-muted-foreground">
            Nur Label — keine verifizierte Anbieteridentität.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant={mode === 'read' ? 'default' : 'outline'}
          className="min-h-11"
          onClick={() => setMode('read')}
        >
          Nur lesen
        </Button>
        <Button
          type="button"
          variant={mode === 'write' ? 'default' : 'outline'}
          className="min-h-11"
          onClick={() => setMode('write')}
        >
          Schreiben erlaubt
        </Button>
        <Button
          type="button"
          className="min-h-11 gap-1.5"
          disabled={busy}
          onClick={() => void onCreate()}
        >
          <Plus size={16} aria-hidden />
          Verbindung anlegen
        </Button>
      </div>

      {lastToken ? (
        <div className="rounded-md border border-primary/40 bg-muted/40 p-2 text-xs">
          <p className="font-medium">Token (nur einmal sichtbar)</p>
          <code className="mt-1 block break-all font-mono text-[11px]">{lastToken}</code>
          <Button
            type="button"
            variant="outline"
            className="mt-2 min-h-11 gap-1.5"
            onClick={() => void navigator.clipboard.writeText(lastToken)}
          >
            <Copy size={14} aria-hidden />
            Token kopieren
          </Button>
          {manualSnippet ? (
            <pre className="mt-2 max-h-40 overflow-auto rounded bg-background p-2 font-mono text-[10px]">
              {manualSnippet}
            </pre>
          ) : null}
        </div>
      ) : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <ul className="space-y-2">
        {connections.map((conn) => (
          <li
            key={conn.id}
            className="rounded-md border border-border p-2 text-xs"
            data-mcp-connection-id={conn.id}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{conn.displayName}</span>
              <span className="text-muted-foreground">
                {conn.verifiedIdentity ?? 'Externer MCP-Client'}
              </span>
              <span className="font-mono text-[10px]">{conn.transport}</span>
              <span>{conn.enabled && !conn.revoked ? 'aktivierbar' : 'deaktiviert/widerrufen'}</span>
            </div>
            <p className="mt-1 text-muted-foreground">
              Rechte: {conn.permissions.mode} · zuletzt gesehen: {conn.lastSeenAt ?? '—'} ·
              verifiziert: {conn.lastVerifiedAt ?? 'nein'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 gap-1"
                onClick={() =>
                  void testAibertoMcpConnection(conn.id).then((r) => {
                    setError(r.status === 'ok' ? null : r.message);
                    void reload();
                  })
                }
              >
                <CheckCircle size={14} aria-hidden />
                Testen
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 gap-1"
                onClick={() =>
                  void patchAibertoMcpConnection(conn.id, { enabled: !conn.enabled }).then(() =>
                    reload(),
                  )
                }
              >
                <Prohibit size={14} aria-hidden />
                {conn.enabled ? 'Deaktivieren' : 'Aktivieren'}
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-11 gap-1"
                onClick={() =>
                  void revokeAibertoMcpConnection(conn.id).then(() => reload())
                }
              >
                <Trash size={14} aria-hidden />
                Widerrufen
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
