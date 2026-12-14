import { useState } from 'react';

export default function Login({ onLogin, onSignUp }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const reset = () => {
    setFullName('');
    setUsername('');
    setPassword('');
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const credentials = {
        full_name: fullName.trim(),
        username: username.trim().toLowerCase(),
        password,
      };
      if (isSignUp) await onSignUp(credentials);
      else await onLogin({ username: credentials.username, password });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="login-bg-container">
      <section className="login-glass-card">
        <div className="login-brand">
          <div className="login-logo">C</div>
          <span>Cribly</span>
        </div>

        <div className="login-heading">
          <h1>{isSignUp ? 'Create account' : 'Welcome back'}</h1>
          <p>{isSignUp ? 'Create your Cribly trading account' : 'Log in to continue trading'}</p>
        </div>

        {error && <div className="auth-error" role="alert">{error}</div>}

        <form onSubmit={handleSubmit}>
          {isSignUp && (
            <div className="form-group">
              <label htmlFor="full-name">Full Name</label>
              <input
                id="full-name"
                name="full_name"
                type="text"
                placeholder="Enter your full name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                required
              />
            </div>
          )}

          <div className="form-group">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              type="text"
              placeholder="Enter your username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              minLength={3}
              maxLength={40}
              pattern="[A-Za-z0-9_.@-]+"
              title="Use 3–40 letters, numbers, dots, underscores, @ or hyphens."
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              placeholder={isSignUp ? 'Create a password (at least 8 characters)' : 'Enter your password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              minLength={isSignUp ? 8 : 1}
              maxLength={128}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary login-action-btn" disabled={isSubmitting}>
            {isSubmitting ? 'Please wait…' : isSignUp ? 'Create account' : 'Log In'}
          </button>
        </form>

        <p className="login-switch">
          {isSignUp ? 'Already have an account?' : "Don't have an account?"}
          <button
            type="button"
            onClick={() => { setIsSignUp((value) => !value); reset(); }}
            disabled={isSubmitting}
          >
            {isSignUp ? 'Log in' : 'Sign up'}
          </button>
        </p>

        <p className="login-disclaimer">
          By continuing, you agree to the Cribly terms and privacy policy.
        </p>
      </section>
    </main>
  );
}
