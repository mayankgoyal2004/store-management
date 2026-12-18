import * as React from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle, ArrowRight, BadgeCheck, CalendarClock, CheckCircle2,
  Eye, EyeOff, KeyRound, Lock, LogOut, Mail, Monitor, ShieldCheck,
  Sparkles, Store, Sun, Moon, Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useErpStore } from '@/store/useErpStore';
import { ApiError, broadcastAuthEvent, setAccessToken } from '@/services/apiClient';
import { erpApi } from '@/services/erpApi';
import { queryClient } from '@/App';
import { Button } from '@/components/ui/button';
import { Input, PasswordInput } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const MAX_BCRYPT_BYTES = 72;

function within72Utf8Bytes(val: string): boolean {
  return new TextEncoder().encode(val).length <= MAX_BCRYPT_BYTES;
}

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid work email address'),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters')
    .refine(within72Utf8Bytes, 'Password must not exceed 72 UTF-8 bytes'),
});

type LoginValues = z.infer<typeof loginSchema>;

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(6, 'Enter your temporary/current password')
      .refine(within72Utf8Bytes, 'Password must not exceed 72 UTF-8 bytes'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .refine(within72Utf8Bytes, 'Password must not exceed 72 UTF-8 bytes'),
    confirmPassword: z.string().min(8, 'Confirm your new password'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'New password must differ from current password',
    path: ['newPassword'],
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

type ShowcaseTab = 'outlets' | 'staff' | 'catalog';

export function LoginPage() {
  const navigate = useNavigate();
  const { authStatus, authUser, organization, theme, toggleTheme, setSession, clearSession } =
    useErpStore();

  const brandingQuery = useQuery({
    queryKey: ['public-branding'],
    queryFn: () => erpApi.getPublicBranding(),
    retry: false,
    staleTime: 60_000,
  });

  const brandName =
    organization?.brandName ||
    organization?.name ||
    brandingQuery.data?.data.brandName ||
    brandingQuery.data?.data.name ||
    '24Seven ERP';
  const brandLogoUrl =
    organization?.brandLogoUrl || brandingQuery.data?.data.brandLogoUrl || null;
  const brandInitials =
    brandName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'FM';

  const [showcaseTab, setShowcaseTab] = React.useState<ShowcaseTab>('outlets');
  const [showPassword, setShowPassword] = React.useState(false);
  const [capsLockOn, setCapsLockOn] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const requirePasswordChange =
    authStatus === 'authenticated' && Boolean(authUser?.mustChangePassword);

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const handlePasswordKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const onLoginSubmit = async (values: LoginValues) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const res = await erpApi.login(values);
      const token = res.data.accessToken;
      if (!token) {
        throw new Error('Server did not return an access token');
      }
      setAccessToken(token);
      queryClient.clear();
      setSession(res.data);
      broadcastAuthEvent({ type: 'LOGIN', adminId: res.data.user.id });

      if (res.data.user.mustChangePassword) {
        passwordForm.reset({
          currentPassword: values.password,
          newPassword: '',
          confirmPassword: '',
        });
        toast.info('Password change required before entering workspace.');
        return;
      }

      toast.success(`Signed in as ${res.data.user.name}`);
      navigate({ to: '/' });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.';
      setServerError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const onChangePasswordSubmit = async (values: ChangePasswordValues) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const res = await erpApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      setAccessToken(res.data.accessToken);
      const me = await erpApi.getMe();
      queryClient.clear();
      setSession(me.data);
      broadcastAuthEvent({ type: 'PASSWORD_CHANGED', adminId: me.data.user.id });
      toast.success('Password updated. Welcome to 24Seven ERP.');
      navigate({ to: '/' });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to change password. Please try again.';
      setServerError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOutFromFirstLogin = async () => {
    try {
      await erpApi.logout();
    } catch {
      // Clear local session regardless
    }
    setAccessToken(null);
    clearSession();
    queryClient.clear();
    broadcastAuthEvent({ type: 'LOGOUT' });
    setServerError(null);
    passwordForm.reset();
  };

  return (
    <div className="min-h-screen w-full bg-background text-foreground grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr]">
      {/* LEFT SIDE — SaaS Platform Overview & Security Canvas */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-slate-950 text-slate-100 p-8 xl:p-12 border-r border-slate-800/80">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(16,185,129,0.22),transparent_45%),radial-gradient(circle_at_85%_80%,rgba(14,165,233,0.14),transparent_42%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt={brandName}
                className="h-10 w-10 rounded-xl object-cover shadow-lg shadow-emerald-600/30 ring-1 ring-emerald-400/40"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-sm font-bold text-white shadow-lg shadow-emerald-600/30 ring-1 ring-emerald-400/40">
                {brandInitials}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">{brandName}</span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Cloud API
                </span>
              </div>
              <p className="text-xs text-slate-400">Multi-Store Grocery ERP &amp; POS</p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
            <span className="relative flex h-2 w-2">
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>Outlet-Scoped RBAC Active</span>
          </div>
        </div>

        {/* Center Hero + Interactive Architecture Preview */}
        <div className="relative z-10 my-auto py-8 space-y-6 max-w-xl">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>24/7 Multi-Outlet Operations</span>
            </div>
            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-[1.15]">
              Run every store, aisle, and team from one command center.
            </h1>
            <p className="text-sm text-slate-300/90 leading-relaxed">
              Server-enforced outlet access, staff placements &amp; overnight shifts, centralized
              SKU catalogs with per-store overrides, and immutable audit logs.
            </p>
          </div>

          {/* Interactive Feature Overview Card */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-4 shadow-2xl backdrop-blur-md space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-1.5">
                {([
                  { id: 'outlets', label: 'Outlet Isolation', icon: Store },
                  { id: 'staff', label: 'Staff & Shifts', icon: CalendarClock },
                  { id: 'catalog', label: 'Catalog & Overrides', icon: Monitor },
                ] as const).map((tab) => {
                  const Icon = tab.icon;
                  const active = showcaseTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setShowcaseTab(tab.id)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                        active
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-200'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <span className="text-[10px] font-medium uppercase tracking-wider text-emerald-400">
                Enterprise Controls
              </span>
            </div>

            {showcaseTab === 'outlets' && (
              <div className="space-y-2.5 text-xs text-slate-300">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">Organization &amp; Store Scopes</div>
                    <div className="text-[11px] text-slate-400">
                      Owners manage all outlets; branch managers &amp; cashiers see only assigned stores.
                    </div>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">Rotating Session Credentials</div>
                    <div className="text-[11px] text-slate-400">
                      In-memory access tokens paired with HTTP-only rotating refresh cookies.
                    </div>
                  </div>
                  <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                </div>
              </div>
            )}

            {showcaseTab === 'staff' && (
              <div className="space-y-2.5 text-xs text-slate-300">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="font-semibold text-white">Directory Placements &amp; Login Grants</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Schedule staff across branches even before portal login activation, with overnight
                    24/7 shift templates and immediate offboarding revocation.
                  </div>
                </div>
              </div>
            )}

            {showcaseTab === 'catalog' && (
              <div className="space-y-2.5 text-xs text-slate-300">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <div className="font-semibold text-white">Central SKU Master + Branch Pricing</div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Organization-wide SKUs and barcodes with per-outlet availability and selling price
                    overrides.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Security Strip */}
        <div className="relative z-10 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> HTTP-Only Refresh Rotation
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" /> Outlet-Scoped RBAC
          </span>
          <span className="inline-flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-emerald-400" /> Transactional Audit Trail
          </span>
        </div>
      </aside>

      {/* RIGHT SIDE — Live Authentication & First-Login Password Change */}
      <main className="flex flex-col justify-between bg-background px-5 py-6 sm:px-10 lg:px-12 xl:px-16">
        {/* Top Utility Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 lg:hidden">
            {brandLogoUrl ? (
              <img
                src={brandLogoUrl}
                alt={brandName}
                className="h-8 w-8 rounded-lg object-cover"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-xs font-bold text-white">
                {brandInitials}
              </div>
            )}
            <div>
              <div className="text-xs font-bold leading-tight">{brandName}</div>
              <div className="text-[10px] text-muted-foreground">Multi-Store Retail</div>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Live Workspace Authentication
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card hover:bg-muted transition-colors"
            title="Toggle light/dark mode"
            aria-label="Toggle light/dark mode"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* Center Card */}
        <div className="mx-auto my-auto w-full max-w-[420px] py-8 space-y-6">
          {requirePasswordChange ? (
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm space-y-5">
              <div className="space-y-1.5">
                <Badge tone="amber">First-Login Security Step</Badge>
                <h2 className="text-xl font-bold tracking-tight">Set a new password</h2>
                <p className="text-xs text-muted-foreground">
                  Signed in as <span className="font-medium text-foreground">{authUser?.email}</span>.
                  Change your temporary password before accessing outlets or staff records.
                </p>
              </div>

              {serverError && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{serverError}</span>
                </div>
              )}

              <form
                onSubmit={passwordForm.handleSubmit(onChangePasswordSubmit)}
                className="space-y-3.5"
                noValidate
              >
                <div className="space-y-1.5">
                  <label htmlFor="cp-current" className="text-xs font-medium">
                    Current / Temporary Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="cp-current"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      className="h-9 pl-9 pr-9"
                      {...passwordForm.register('currentPassword')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {passwordForm.formState.errors.currentPassword && (
                    <p className="text-[11px] text-destructive">
                      {passwordForm.formState.errors.currentPassword.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cp-new" className="text-xs font-medium">
                    New Password (min 8 chars, max 72 UTF-8 bytes)
                  </label>
                  <PasswordInput
                    id="cp-new"
                    autoComplete="new-password"
                    className="h-9"
                    {...passwordForm.register('newPassword')}
                  />
                  {passwordForm.formState.errors.newPassword && (
                    <p className="text-[11px] text-destructive">
                      {passwordForm.formState.errors.newPassword.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="cp-confirm" className="text-xs font-medium">
                    Confirm New Password
                  </label>
                  <PasswordInput
                    id="cp-confirm"
                    autoComplete="new-password"
                    className="h-9"
                    {...passwordForm.register('confirmPassword')}
                  />
                  {passwordForm.formState.errors.confirmPassword && (
                    <p className="text-[11px] text-destructive">
                      {passwordForm.formState.errors.confirmPassword.message}
                    </p>
                  )}
                </div>

                <Button type="submit" size="lg" disabled={submitting} className="w-full h-10 text-xs font-semibold">
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Updating password...
                    </>
                  ) : (
                    <>
                      Save New Password &amp; Enter Workspace <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>

              <button
                type="button"
                onClick={handleSignOutFromFirstLogin}
                className="inline-flex w-full items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign out and use a different account
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <Badge tone="emerald">Store Operations Portal</Badge>
                <h2 className="text-2xl font-bold tracking-tight">Sign in to your account</h2>
                <p className="text-xs text-muted-foreground">
                  Sign in with your 24 Seven staff credentials to access your authorized outlets.
                </p>
              </div>

              {serverError && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{serverError}</span>
                </div>
              )}

              <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="text-xs font-medium text-foreground">
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@24seven.in"
                      className="h-9 pl-9"
                      {...loginForm.register('email')}
                    />
                  </div>
                  {loginForm.formState.errors.email && (
                    <p className="flex items-center gap-1 text-[11px] text-destructive">
                      <AlertCircle className="h-3 w-3" />
                      {loginForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="text-xs font-medium text-foreground">
                      Password
                    </label>
                    {capsLockOn && (
                      <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        Caps Lock is on
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      className="h-9 pl-9 pr-9"
                      onKeyUp={handlePasswordKeyEvent}
                      onKeyDown={handlePasswordKeyEvent}
                      {...loginForm.register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password && (
                    <p className="flex items-center gap-1 text-[11px] text-destructive">
                      <AlertCircle className="h-3 w-3" />
                      {loginForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting}
                  className="w-full h-10 text-xs font-semibold"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Signing in...
                    </>
                  ) : (
                    <>
                      Sign in to 24Seven ERP <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>

              <p className="text-[11px] text-muted-foreground">
                Need a password reset? Ask an authorized Store Manager or Organization Owner to reset
                your temporary password from Staff &amp; Roles.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-muted-foreground border-t border-border/60 pt-4">
          <span>© 2026 24 Seven Retail Technologies</span>
          <span>Server-Enforced RBAC &amp; Audit Trail</span>
        </div>
      </main>
    </div>
  );
}
