"use client";

import { FormEvent, useEffect, useState } from "react";
import { Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";

export default function Login() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<"login" | "forgot" | "reset">("login");
  const [accessToken, setAccessToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const token = fragment.get("access_token");
    if (fragment.get("type") === "recovery" && token) {
      setAccessToken(token); setMode("reset");
      window.history.replaceState(null, "", window.location.pathname);
    } else if (fragment.get("error_code") === "otp_expired") {
      setError("Liên kết đã hết hạn. Hãy yêu cầu một email khôi phục mới.");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!username.trim() || password.length < 4) {
      setError("Vui lòng nhập tên đăng nhập và mật khẩu hợp lệ.");
      return;
    }
    const normalized = username.trim().toLowerCase();
    let account: { name?: string; role?: string; status?: string; permissions?: string[] } | null = null;
    try {
      const response = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: normalized, password }), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setError(result?.error || "Tên đăng nhập hoặc mật khẩu không chính xác."); return; }
      account = result;
    } catch { setError("Không thể kết nối máy chủ."); return; }
    setError("");
    const role = account?.role || "Member";
    localStorage.setItem("mediguard_user", JSON.stringify({ name: account?.name || username.trim(), role, permissions: account?.permissions || [] }));
    router.push("/dashboard");
  }

  async function requestRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    try {
      const response = await fetch("/api/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setError(result?.error || "Không thể gửi email khôi phục."); return; }
      setMessage(result.message);
    } catch { setError("Không thể kết nối máy chủ."); }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    if (newPassword.length < 8 || newPassword !== confirmPassword) { setError("Mật khẩu mới phải có ít nhất 8 ký tự và hai ô phải trùng nhau."); return; }
    try {
      const response = await fetch("/api/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accessToken, password: newPassword }), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setError(result?.error || "Không thể cập nhật mật khẩu."); return; }
      setMessage(result.message); setMode("login"); setPassword(""); setNewPassword(""); setConfirmPassword("");
    } catch { setError("Không thể kết nối máy chủ."); }
  }

  function switchMode(nextMode: "login" | "forgot") { setMode(nextMode); setError(""); setMessage(""); }

  return (
    <main className="login-page">
      <div className="login-orb login-orb-one" />
      <div className="login-orb login-orb-two" />
      <div className="login-orb login-orb-three" />
      <section className="login-card login-card-option2" aria-label="Đăng nhập MediGuard">
        <div className="login-icon"><LockKeyhole size={29} strokeWidth={2.1} /></div>
        <h1>{mode === "login" ? "Login to Continue" : mode === "forgot" ? "Khôi phục mật khẩu" : "Đặt mật khẩu mới"}</h1>
        <p className="login-subtitle">{mode === "login" ? "Access your account" : mode === "forgot" ? "Nhập tên đăng nhập để nhận email khôi phục" : "Tạo mật khẩu mới cho tài khoản của bạn"}</p>
        {mode === "login" && <form onSubmit={submit} className="login-form">
          <label htmlFor="username">Tên đăng nhập</label>
          <div className="login-input-wrap"><UserRound size={19} /><input id="username" required type="text" value={username} onChange={event => setUsername(event.target.value)} placeholder="Nhập tên đăng nhập" autoComplete="username" /></div>
          <label htmlFor="password">Mật khẩu</label>
          <div className="login-input-wrap"><LockKeyhole size={19} /><input id="password" required type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} placeholder="Nhập mật khẩu" autoComplete="current-password" /><button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
          <div className="login-options"><label className="remember-label"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /> <span>Ghi nhớ đăng nhập</span></label><button type="button" className="password-toggle" onClick={() => switchMode("forgot")}>Quên mật khẩu?</button></div>
          {error && <p className="login-error" role="alert">{error}</p>}{message && <p className="login-success" role="status">{message}</p>}
          <button type="submit" className="login-submit">Đăng nhập</button>
        </form>}
        {mode === "forgot" && <form onSubmit={requestRecovery} className="login-form"><label htmlFor="recovery-username">Tên đăng nhập</label><div className="login-input-wrap"><UserRound size={19} /><input id="recovery-username" required type="text" value={username} onChange={event => setUsername(event.target.value)} placeholder="Nhập tên đăng nhập" autoComplete="username" /></div>{error && <p className="login-error" role="alert">{error}</p>}{message && <p className="login-success" role="status">{message}</p>}<button type="submit" className="login-submit">Gửi email khôi phục</button><button type="button" className="password-toggle" onClick={() => switchMode("login")}>Quay lại đăng nhập</button></form>}
        {mode === "reset" && <form onSubmit={updatePassword} className="login-form"><label htmlFor="new-password">Mật khẩu mới</label><div className="login-input-wrap"><LockKeyhole size={19} /><input id="new-password" required type={showPassword ? "text" : "password"} value={newPassword} onChange={event => setNewPassword(event.target.value)} placeholder="Ít nhất 8 ký tự" autoComplete="new-password" /></div><label htmlFor="confirm-password">Nhập lại mật khẩu</label><div className="login-input-wrap"><LockKeyhole size={19} /><input id="confirm-password" required type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Nhập lại mật khẩu mới" autoComplete="new-password" /></div>{error && <p className="login-error" role="alert">{error}</p>}{message && <p className="login-success" role="status">{message}</p>}<button type="submit" className="login-submit">Lưu mật khẩu mới</button></form>}
        <p className="login-footer">MediGuard · Quản lý thuốc an toàn và hiệu quả</p>
      </section>
    </main>
  );
}



