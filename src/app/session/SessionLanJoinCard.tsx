/**
 * SessionLanJoinCard — GM opt-in LAN QR code join card for Session Lobby (#1552).
 * Location: src/app/session/SessionLanJoinCard.tsx
 *
 * Matte flat surface (Tief-Obsidian / Warmes Papier), Petrol active / Gold hover,
 * zero shadow-sm, zero lucide-react, zero native <select>, >=44px touch targets.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowsOutSimple,
  Check,
  CircleNotch,
  Copy,
  DeviceMobile,
  Lock,
  WifiHigh,
  XCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { Button } from '../../shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../shared/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '../../shared/ui/select';
import { QrCodeSvg } from '../../shared/ui/QrCodeSvg';
import { useLocale } from '../../lib/i18n';
import {
  lanJoinService,
  type LanJoinStatusVm,
} from '../../infrastructure/ops/lan-join-service';

type SessionLanJoinCardProps = {
  readonly sessionId: string;
};

async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

function formatExpiryTime(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString(locale === 'de' ? 'de-DE' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SessionLanJoinCard({ sessionId }: SessionLanJoinCardProps) {
  const { t, locale } = useLocale();
  const [status, setStatus] = useState<LanJoinStatusVm | null>(null);
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'open' | 'close' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadStatus = useCallback(async () => {
    if (!sessionId.trim()) return;
    try {
      setErrorMsg(null);
      const next = await lanJoinService.getStatus(sessionId);
      setStatus(next);
      setSelectedIp((prev) => {
        if (prev && next.availableIps.some((c) => c.address === prev)) return prev;
        return next.lanIp ?? next.availableIps[0]?.address ?? '';
      });
    } catch {
      setErrorMsg(t('sagaSession.session.lanJoin.errorLoadFailed'));
    } finally {
      setLoading(false);
    }
  }, [sessionId, t]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleOpen = async (preferredIp?: string) => {
    setBusy('open');
    setErrorMsg(null);
    try {
      const next = await lanJoinService.open(sessionId, {
        preferredIp: preferredIp ?? (selectedIp || null),
      });
      setStatus(next);
      if (next.lanIp) setSelectedIp(next.lanIp);
      toast.success(t('sagaSession.session.lanJoin.openedToast'));
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const message = raw.includes('LAN_LISTENER_LOCAL_ONLY')
        ? t('sagaSession.session.lanJoin.errorLoopbackOnly')
        : raw.includes('LAN_ORIGIN_NOT_TRUSTED')
          ? t('sagaSession.session.lanJoin.errorOriginNotTrusted')
          : raw.includes('LAN_IP_UNAVAILABLE')
            ? t('sagaSession.session.lanJoin.errorNoIp')
            : t('sagaSession.session.lanJoin.errorOpenFailed');
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  };

  const handleClose = async () => {
    setBusy('close');
    setErrorMsg(null);
    try {
      const next = await lanJoinService.close(sessionId);
      setStatus(next);
      setDialogOpen(false);
      toast.success(t('sagaSession.session.lanJoin.closedToast'));
    } catch {
      const message = t('sagaSession.session.lanJoin.errorCloseFailed');
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async (kind: 'code' | 'url', value: string | null) => {
    if (!value) return;
    try {
      await copyToClipboard(value);
      if (kind === 'code') {
        setCodeCopied(true);
        toast.success(t('sagaSession.session.lanJoin.codeCopied'));
        window.setTimeout(() => setCodeCopied(false), 2000);
      } else {
        setUrlCopied(true);
        toast.success(t('sagaSession.session.lanJoin.urlCopied'));
        window.setTimeout(() => setUrlCopied(false), 2000);
      }
    } catch {
      toast.error(t('sagaSession.session.lanJoin.copyFailed'));
    }
  };

  const effectiveJoinUrl = status?.joinUrl ?? status?.localUrl ?? null;
  const isOpen =
    status?.status === 'lan-open' && Boolean(effectiveJoinUrl) && Boolean(status.joinCode);
  const isLoopbackFallback = isOpen && !status?.joinUrl && Boolean(status?.localUrl);
  const isListenerBlocked = Boolean(status && !isOpen && !status.lanReachable);
  const availableIps = status?.availableIps ?? [];
  const expiresAtMs = status?.expiresAt ? Date.parse(status.expiresAt) : Number.NaN;
  const ttlMinutes = Number.isFinite(expiresAtMs)
    ? Math.max(0, Math.ceil((expiresAtMs - nowMs) / 60_000))
    : status?.ttlSecondsRemaining != null
      ? Math.max(0, Math.ceil(status.ttlSecondsRemaining / 60))
      : null;

  useEffect(() => {
    if (!isOpen || !status?.expiresAt) return;
    const expiryMs = Date.parse(status.expiresAt);
    if (!Number.isFinite(expiryMs)) return;
    setNowMs(Date.now());
    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    const msUntilExpiry = expiryMs - Date.now();
    const refreshTimer = window.setTimeout(
      () => {
        void loadStatus();
      },
      Math.max(250, msUntilExpiry + 250),
    );
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(refreshTimer);
    };
  }, [isOpen, status?.expiresAt, loadStatus]);

  return (
    <section
      className="mt-2 min-w-0 shrink-0 rounded-lg border border-border bg-card p-3 sm:p-4"
      data-session-lan-join-card=""
      data-lan-join-status={isOpen ? 'lan-open' : 'local-only'}
      aria-labelledby="session-lan-join-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-primary">
            <DeviceMobile className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2
              id="session-lan-join-heading"
              className="text-sm font-bold leading-tight text-foreground sm:text-base"
            >
              {t('sagaSession.session.lanJoin.title')}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t('sagaSession.session.lanJoin.subtitle')}
            </p>
          </div>
        </div>

        <span
          className={
            isOpen
              ? 'inline-flex shrink-0 items-center gap-1.5 rounded-md border border-primary/50 bg-primary/15 px-2.5 py-1 text-xs font-semibold text-primary'
              : 'inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground'
          }
          data-lan-join-badge=""
        >
          {isOpen ? (
            <WifiHigh className="size-3.5" aria-hidden />
          ) : (
            <Lock className="size-3.5" aria-hidden />
          )}
          {isOpen
            ? t('sagaSession.session.lanJoin.statusLanOpen')
            : t('sagaSession.session.lanJoin.statusLocalOnly')}
        </span>
      </div>

      {errorMsg ? (
        <p className="mt-2.5 text-xs font-medium text-destructive" role="alert">
          {errorMsg}
        </p>
      ) : null}

      {loading && !status ? (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <CircleNotch className="size-4 animate-spin" aria-hidden />
          <span>{t('sagaSession.session.lobby.loading')}</span>
        </div>
      ) : isOpen && status && effectiveJoinUrl && status.joinCode ? (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setDialogOpen(true)}
              className="group inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-white p-1.5 transition-colors hover:border-[#DBA038] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label={t('sagaSession.session.lanJoin.expandQr')}
              data-lan-join-qr-trigger=""
            >
              <QrCodeSvg
                value={effectiveJoinUrl}
                size={168}
                label={t('sagaSession.session.lanJoin.qrAria')}
                className="border-0"
              />
            </button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full hover:border-[#DBA038]"
              onClick={() => setDialogOpen(true)}
              data-lan-join-expand=""
            >
              <ArrowsOutSimple className="mr-2 size-4" aria-hidden />
              {t('sagaSession.session.lanJoin.expandQr')}
            </Button>
          </div>

          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="rounded-md border border-border bg-background p-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('sagaSession.session.lanJoin.shortCodeLabel')}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span
                  className="font-mono text-lg font-bold tracking-[0.14em] text-foreground"
                  data-lan-join-code=""
                  translate="no"
                >
                  {status.joinCode}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 hover:border-[#DBA038]"
                  onClick={() => void handleCopy('code', status.joinCode)}
                  aria-label={t('sagaSession.session.lanJoin.copyCodeAria')}
                  data-lan-join-copy-code=""
                >
                  {codeCopied ? (
                    <Check className="mr-1.5 size-4" aria-hidden />
                  ) : (
                    <Copy className="mr-1.5 size-4" aria-hidden />
                  )}
                  {t('sagaSession.session.lanJoin.copyCode')}
                </Button>
              </div>
            </div>

            <div className="rounded-md border border-border bg-background p-2.5">
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground">
                {t('sagaSession.session.lanJoin.joinUrlLabel')}
              </p>
              <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <code
                  className="min-w-0 flex-1 break-all font-mono text-xs text-foreground"
                  data-lan-join-url=""
                  translate="no"
                >
                  {effectiveJoinUrl}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 hover:border-[#DBA038]"
                  onClick={() => void handleCopy('url', effectiveJoinUrl)}
                  aria-label={t('sagaSession.session.lanJoin.copyUrlAria')}
                  data-lan-join-copy-url=""
                >
                  {urlCopied ? (
                    <Check className="mr-1.5 size-4" aria-hidden />
                  ) : (
                    <Copy className="mr-1.5 size-4" aria-hidden />
                  )}
                  {t('sagaSession.session.lanJoin.copyUrl')}
                </Button>
              </div>
            </div>

            {availableIps.length > 1 ? (
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="lan-join-ip-select"
                  className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {t('sagaSession.session.lanJoin.interfaceLabel')}
                </label>
                <Select
                  value={selectedIp}
                  onValueChange={(nextIp) => {
                    setSelectedIp(nextIp);
                    void handleOpen(nextIp);
                  }}
                  disabled={busy !== null}
                >
                  <SelectTrigger
                    id="lan-join-ip-select"
                    className="min-h-11 w-full bg-background font-mono text-xs"
                    data-lan-join-ip-select=""
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableIps.map((candidate) => (
                      <SelectItem key={candidate.address} value={candidate.address}>
                        <SelectItemText>
                          <span className="font-mono text-xs">
                            {candidate.address} · {candidate.interfaceName}
                            {candidate.virtual
                              ? ` ${t('sagaSession.session.lanJoin.interfaceVirtual')}`
                              : ''}
                          </span>
                        </SelectItemText>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {isLoopbackFallback ? (
              <p className="text-xs font-medium text-[#DBA038]" role="status" data-lan-join-loopback-warning="">
                {t('sagaSession.session.lanJoin.errorNoIp')}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="font-mono text-xs text-muted-foreground" data-lan-join-expiry="">
                {status.expiresAt && ttlMinutes !== null && ttlMinutes > 0
                  ? t('sagaSession.session.lanJoin.expiresAt', {
                      time: formatExpiryTime(status.expiresAt, locale),
                      minutes: String(ttlMinutes),
                    })
                  : t('sagaSession.session.lanJoin.expired')}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0 border-destructive/45 text-destructive hover:border-destructive hover:bg-destructive/10"
                disabled={busy !== null}
                onClick={() => void handleClose()}
                data-lan-join-close=""
              >
                {busy === 'close' ? (
                  <CircleNotch className="mr-1.5 size-4 animate-spin" aria-hidden />
                ) : (
                  <XCircle className="mr-1.5 size-4" aria-hidden />
                )}
                {busy === 'close'
                  ? t('sagaSession.session.lanJoin.closing')
                  : t('sagaSession.session.lanJoin.closeCta')}
              </Button>
            </div>
          </div>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent className="bg-card text-foreground sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>{t('sagaSession.session.lanJoin.dialogTitle')}</DialogTitle>
                <DialogDescription>
                  {t('sagaSession.session.lanJoin.dialogDescription')}
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col items-center gap-3 py-2">
                <div className="rounded-md border border-border bg-white p-2">
                  <QrCodeSvg
                    value={effectiveJoinUrl}
                    size={260}
                    label={t('sagaSession.session.lanJoin.qrAria')}
                    className="border-0"
                  />
                </div>
                <p
                  className="font-mono text-xl font-bold tracking-[0.16em] text-foreground"
                  translate="no"
                >
                  {status.joinCode}
                </p>
                <code className="break-all text-center font-mono text-xs text-muted-foreground">
                  {effectiveJoinUrl}
                </code>
                <div className="flex w-full flex-col gap-2 sm:flex-row">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 flex-1 hover:border-[#DBA038]"
                    onClick={() => void handleCopy('url', effectiveJoinUrl)}
                  >
                    <Copy className="mr-1.5 size-4" aria-hidden />
                    {t('sagaSession.session.lanJoin.copyUrl')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 flex-1 border-destructive/45 text-destructive hover:border-destructive hover:bg-destructive/10"
                    disabled={busy !== null}
                    onClick={() => void handleClose()}
                  >
                    <XCircle className="mr-1.5 size-4" aria-hidden />
                    {t('sagaSession.session.lanJoin.closeCta')}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {isListenerBlocked && status ? (
            <div
              className="rounded-md border border-[#DBA038]/50 bg-background px-3 py-2.5"
              data-lan-join-config-guidance=""
              role="status"
            >
              <p className="text-xs font-semibold text-foreground">
                {t('sagaSession.session.lanJoin.loopbackOnlyTitle', {
                  host: status.bindHost,
                })}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {status.unavailableReason === 'NO_PRIVATE_LAN_IP'
                  ? t('sagaSession.session.lanJoin.errorNoIp')
                  : t('sagaSession.session.lanJoin.loopbackOnlyHint')}
              </p>
              {status.unavailableReason !== 'NO_PRIVATE_LAN_IP' ? (
                <code
                  className="mt-1.5 block break-all rounded border border-border bg-card px-2 py-1 font-mono text-xs text-foreground"
                  translate="no"
                >
                  {t('sagaSession.session.lanJoin.loopbackOnlyCommand')}
                </code>
              ) : null}
            </div>
          ) : null}
          {availableIps.length > 1 && !isListenerBlocked ? (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="lan-join-ip-select-local"
                className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground"
              >
                {t('sagaSession.session.lanJoin.interfaceLabel')}
              </label>
              <Select
                value={selectedIp}
                onValueChange={(nextIp) => setSelectedIp(nextIp)}
                disabled={busy !== null}
              >
                <SelectTrigger
                  id="lan-join-ip-select-local"
                  className="min-h-11 w-full bg-background font-mono text-xs"
                  data-lan-join-ip-select=""
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableIps.map((candidate) => (
                    <SelectItem key={candidate.address} value={candidate.address}>
                      <SelectItemText>
                        <span className="font-mono text-xs">
                          {candidate.address} · {candidate.interfaceName}
                          {candidate.virtual
                            ? ` ${t('sagaSession.session.lanJoin.interfaceVirtual')}`
                            : ''}
                        </span>
                      </SelectItemText>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              {t('sagaSession.session.lanJoin.localOnlyHint')}
            </p>
            <Button
              type="button"
              className="min-h-11 shrink-0 bg-primary text-primary-foreground hover:bg-[#DBA038] hover:text-[#030508]"
              disabled={busy !== null || isListenerBlocked}
              onClick={() => void handleOpen()}
              data-lan-join-open=""
            >
              {busy === 'open' ? (
                <CircleNotch className="mr-2 size-4 animate-spin" aria-hidden />
              ) : (
                <WifiHigh className="mr-2 size-4" aria-hidden />
              )}
              {busy === 'open'
                ? t('sagaSession.session.lanJoin.opening')
                : t('sagaSession.session.lanJoin.openCta')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
