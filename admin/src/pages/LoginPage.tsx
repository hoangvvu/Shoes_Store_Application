import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthInput } from '../components/AuthInput';
import { LockIcon, UserIcon } from '../components/Icons';
import { ROLE_HOME, isEmployeeRole } from '../config/roles';
import { authService } from '../services/auth.service';
import { useAuthStore } from '../store/useAuthStore';
import { getErrorMessage } from '../utils/error';

function EyeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

const toggleBtnStyle = {
  position: 'absolute',
  right: 16,
  top: '50%',
  transform: 'translateY(-50%)',
  display: 'flex',
  alignItems: 'center',
  padding: 4,
  border: 'none',
  background: 'transparent',
  color: 'rgba(255, 255, 255, 0.85)',
  cursor: 'pointer',
} as const;

export default function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!username.trim() || !password) {
      setError('Vui lòng nhập tên đăng nhập và mật khẩu');
      return;
    }
    setLoading(true);
    try {
      const res = await authService.login({ username: username.trim(), password });
      const role = res.user.role;
      if (!isEmployeeRole(role)) {
        setError('Tài khoản không có quyền truy cập trang quản trị');
        return;
      }
      setSession(res, remember);
      navigate(ROLE_HOME[role], { replace: true }); // mỗi vai trò vào đúng layout của mình
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <h1 className="login-card__title">Đăng nhập</h1>

        <AuthInput
          icon={<UserIcon />}
          type="text"
          placeholder="Tên đăng nhập"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoFocus
        />
        <div style={{ position: 'relative' }}>
          <AuthInput
            icon={<LockIcon />}
            type={showPassword ? 'text' : 'password'}
            placeholder="Mật khẩu"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button
            type="button"
            style={toggleBtnStyle}
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          >
            {showPassword ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>

        <div className="login-card__row">
          <label className="login-card__remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Ghi nhớ đăng nhập
          </label>
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setError('');
              setInfo('Vui lòng liên hệ quản trị viên để được cấp lại mật khẩu.');
            }}
          >
            Quên mật khẩu?
          </button>
        </div>

        {error && <p className="login-card__msg login-card__msg--error" role="alert">{error}</p>}
        {info && <p className="login-card__msg login-card__msg--info">{info}</p>}

        <button type="submit" className="login-card__submit" disabled={loading}>
          {loading ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>
      </form>
    </main>
  );
}
