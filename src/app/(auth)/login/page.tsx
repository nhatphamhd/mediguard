"use client";

import { FormEvent, useState } from "react";
import { Eye, EyeOff, LockKeyhole, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";

export default function Login() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!username.trim() || password.length < 4) {
      setError("Vui lòng nhập tên đăng nhập và mật khẩu hợp lệ.");
      return;
    }
    const normalized = username.trim().toLowerCase();
    let account: { name?: string; role?: string; status?: string } | null = null;
    try {
      const response = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: normalized, password }), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setError(result?.error || "Tên đăng nhập hoặc mật khẩu không chính xác."); return; }
      account = result;
    } catch { setError("Không thể kết nối máy chủ."); return; }
    setError("");
    const role = account?.role || "Member";
    localStorage.setItem("mediguard_user", JSON.stringify({ name: account?.name || username.trim(), role }));
    router.push("/dashboard");
  }

  return (
    <main className="login-page">
      <div className="login-orb login-orb-one" />
      <div className="login-orb login-orb-two" />
      <div className="login-orb login-orb-three" />
      <section className="login-card login-card-option2" aria-label="Đăng nhập MediGuard">
        <div className="login-icon"><LockKeyhole size={29} strokeWidth={2.1} /></div>
        <h1>Login to Continue</h1>
        <p className="login-subtitle">Access your account</p>
        <form onSubmit={submit} className="login-form">
          <label htmlFor="username">Tên đăng nhập</label>
          <div className="login-input-wrap"><UserRound size={19} /><input id="username" required type="text" value={username} onChange={event => setUsername(event.target.value)} placeholder="Nhập tên đăng nhập" autoComplete="username" /></div>
          <label htmlFor="password">Mật khẩu</label>
          <div className="login-input-wrap"><LockKeyhole size={19} /><input id="password" required type={showPassword ? "text" : "password"} value={password} onChange={event => setPassword(event.target.value)} placeholder="Nhập mật khẩu" autoComplete="current-password" /><button type="button" className="password-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
          <div className="login-options"><label className="remember-label"><input type="checkbox" checked={remember} onChange={event => setRemember(event.target.checked)} /> <span>Ghi nhớ đăng nhập</span></label></div>
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" className="login-submit">Đăng nhập</button>
        </form>
        <p className="login-footer">MediGuard · Quản lý thuốc an toàn và hiệu quả</p>
      </section>
    </main>
  );
}


