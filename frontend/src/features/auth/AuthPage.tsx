import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, UserPlus } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Stack } from '../../components/layout';
import { Alert, Button, FormField, Input, PageHeading, Surface } from '../../components/ui';
import { ApiClientError } from '../../lib/api/client';
import { useAuth } from '../../lib/auth/useAuth';
import { getSafeRedirectTarget } from '../../lib/auth/redirects';
import { QuantumObservatoryPanel } from './QuantumObservatoryPanel';

export interface AuthPageProps {
  mode: 'login' | 'register';
}

interface FieldErrors {
  display_name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

function mapApiError(error: unknown, mode: 'login' | 'register'): string {
  if (!(error instanceof ApiClientError)) {
    return error instanceof Error
      ? error.message
      : 'An unexpected error occurred. Please try again.';
  }

  if (error.kind === 'network' || error.kind === 'timeout') {
    return 'Unable to reach the authentication service. Please check your connection and try again.';
  }

  if (error.status === 503 || error.code === 'DATABASE_UNAVAILABLE') {
    return 'Authentication service is temporarily unavailable because the database is unreachable.';
  }

  if (error.status === 429 || error.code === 'AUTH_RATE_LIMITED') {
    return 'Too many authentication attempts. Please wait a moment and try again.';
  }

  if (mode === 'login') {
    if (error.status === 401 || error.code === 'AUTH_INVALID_CREDENTIALS') {
      return 'The email or password you entered is incorrect.';
    }
    if (error.status === 403 || error.code === 'AUTH_ACCOUNT_INACTIVE') {
      return 'This account is currently inactive.';
    }
  } else {
    if (error.status === 409 || error.code === 'AUTH_EMAIL_EXISTS') {
      return 'An account with this email address already exists.';
    }
  }

  if (error.status === 422) {
    return error.message || 'Please check the highlighted fields and try again.';
  }

  return error.message || 'Unable to complete authentication.';
}

export function AuthPage({ mode }: AuthPageProps) {
  const isRegister = mode === 'register';
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, isInitializing, status, errorMessage, login, register, clearError } =
    useAuth();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const stateFrom = (location.state as { from?: { pathname?: string; search?: string } } | null)
    ?.from;
  const fromPath = stateFrom?.pathname
    ? `${stateFrom.pathname}${stateFrom.search ?? ''}`
    : undefined;
  const nextTarget = getSafeRedirectTarget(searchParams.get('next') ?? fromPath, '/workspace');

  useEffect(() => {
    setFieldErrors({});
    setSubmitError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [mode]);

  useEffect(() => {
    if (!isInitializing && isAuthenticated) {
      navigate(nextTarget, { replace: true });
    }
  }, [isAuthenticated, isInitializing, navigate, nextTarget]);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (isRegister) {
      const trimmedName = displayName.trim();
      if (trimmedName.length < 2) {
        errors.display_name = 'Enter a display name of at least 2 characters.';
      } else if (trimmedName.length > 80) {
        errors.display_name = 'Display name must be 80 characters or fewer.';
      }
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }

    if (isRegister) {
      if (password.length < 12) {
        errors.password = 'Password must be at least 12 characters.';
      } else if (password.length > 128) {
        errors.password = 'Password must be 128 characters or fewer.';
      }
      if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    } else if (!password) {
      errors.password = 'Enter your password.';
    }

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    setSubmitError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await register({
          display_name: displayName.trim(),
          email: email.trim(),
          password,
        });
      } else {
        await login({
          email: email.trim(),
          password,
        });
      }
      navigate(nextTarget, { replace: true });
    } catch (error) {
      setSubmitError(mapApiError(error, mode));
    } finally {
      setSubmitting(false);
    }
  }

  const switchQuery = nextTarget !== '/workspace' ? `?next=${encodeURIComponent(nextTarget)}` : '';
  const switchHref = `${isRegister ? '/auth/login' : '/auth/register'}${switchQuery}`;

  return (
    <section aria-labelledby="auth-page-title" className="q-fade-in">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7">
          <Stack gap={6}>
            <PageHeading
              id="auth-page-title"
              eyebrow={isRegister ? 'Account Access · Registration' : 'Account Access · Sign In'}
              title={isRegister ? 'Create your Quriosity account' : 'Sign in to Quriosity'}
              lead={
                isRegister
                  ? 'Open your learner workspace to store circuits, Python experiments, and future course completion records.'
                  : 'Access My Workspace and resume your personal quantum workspace.'
              }
            />

            {!submitError && errorMessage && (
              <Alert
                tone={status === 'service_unavailable' ? 'danger' : 'warning'}
                title={
                  status === 'service_unavailable'
                    ? 'Service temporarily unavailable'
                    : 'Session attention required'
                }
              >
                {errorMessage}
              </Alert>
            )}

            {submitError && (
              <Alert
                tone="danger"
                title={isRegister ? 'Registration could not be completed' : 'Sign-in failed'}
              >
                {submitError}
              </Alert>
            )}

            <Surface tone="raised" padded="standard" className="sm:p-7">
              <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
                {isRegister && (
                  <FormField
                    id="auth-display-name"
                    label="Display name"
                    required
                    error={fieldErrors.display_name}
                    helperText="Shown in your workspace header and navigation menu."
                  >
                    {(controlProps) => (
                      <Input
                        {...controlProps}
                        name="displayName"
                        type="text"
                        autoComplete="name"
                        placeholder="Ada Lovelace"
                        value={displayName}
                        onChange={(event) => {
                          setDisplayName(event.target.value);
                          if (fieldErrors.display_name) {
                            setFieldErrors((prev) => ({ ...prev, display_name: undefined }));
                          }
                        }}
                      />
                    )}
                  </FormField>
                )}

                <FormField id="auth-email" label="Email address" required error={fieldErrors.email}>
                  {(controlProps) => (
                    <Input
                      {...controlProps}
                      name="email"
                      type="email"
                      autoComplete={isRegister ? 'email' : 'username'}
                      placeholder="learner@quriosity.org"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                    />
                  )}
                </FormField>

                <FormField
                  id="auth-password"
                  label="Password"
                  required
                  error={fieldErrors.password}
                  helperText={
                    isRegister ? 'Use at least 12 characters for your account password.' : undefined
                  }
                >
                  {(controlProps) => (
                    <div className="relative">
                      <Input
                        {...controlProps}
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={isRegister ? 'new-password' : 'current-password'}
                        placeholder={isRegister ? 'At least 12 characters' : 'Enter your password'}
                        value={password}
                        className="pr-11"
                        onChange={(event) => {
                          setPassword(event.target.value);
                          if (fieldErrors.password) {
                            setFieldErrors((prev) => ({ ...prev, password: undefined }));
                          }
                        }}
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--q-radius-small)] text-[var(--q-text-secondary)] transition-colors hover:bg-[var(--q-surface-interactive)] hover:text-[var(--q-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--q-focus-ring)]"
                      >
                        {showPassword ? (
                          <EyeOff aria-hidden="true" className="h-4 w-4" />
                        ) : (
                          <Eye aria-hidden="true" className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  )}
                </FormField>

                {isRegister && (
                  <FormField
                    id="auth-confirm-password"
                    label="Confirm password"
                    required
                    error={fieldErrors.confirmPassword}
                  >
                    {(controlProps) => (
                      <div className="relative">
                        <Input
                          {...controlProps}
                          name="confirmPassword"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Repeat your password"
                          value={confirmPassword}
                          className="pr-11"
                          onChange={(event) => {
                            setConfirmPassword(event.target.value);
                            if (fieldErrors.confirmPassword) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                confirmPassword: undefined,
                              }));
                            }
                          }}
                        />
                        <button
                          type="button"
                          aria-label={
                            showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                          }
                          aria-pressed={showConfirmPassword}
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[var(--q-radius-small)] text-[var(--q-text-secondary)] transition-colors hover:bg-[var(--q-surface-interactive)] hover:text-[var(--q-text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--q-focus-ring)]"
                        >
                          {showConfirmPassword ? (
                            <EyeOff aria-hidden="true" className="h-4 w-4" />
                          ) : (
                            <Eye aria-hidden="true" className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    )}
                  </FormField>
                )}

                <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={submitting}
                    loadingLabel={isRegister ? 'Creating account…' : 'Signing in…'}
                    leadingIcon={
                      isRegister ? (
                        <UserPlus aria-hidden="true" className="h-4 w-4" />
                      ) : (
                        <Lock aria-hidden="true" className="h-4 w-4" />
                      )
                    }
                    className="w-full sm:w-auto"
                  >
                    {isRegister ? 'Create account' : 'Sign in'}
                  </Button>

                  <p className="text-[length:var(--q-text-body-sm)] text-[var(--q-text-secondary)]">
                    {isRegister ? 'Already have an account? ' : 'New to Quriosity? '}
                    <Link
                      to={switchHref}
                      className="font-medium text-[var(--q-coral)] underline underline-offset-4 transition-colors hover:text-[var(--q-text-primary)]"
                    >
                      {isRegister ? 'Sign in' : 'Create an account'}
                    </Link>
                  </p>
                </div>
              </form>
            </Surface>
          </Stack>
        </div>

        <aside aria-label="Session overview" className="lg:col-span-5">
          <QuantumObservatoryPanel mode={mode} />
        </aside>
      </div>
    </section>
  );
}
