import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  if (user) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    try {
      await login(email, password);
      navigate("/");
    } catch {
      setError("Unable to sign in. Check your credentials.");
    }
  };

  const inputClass = "w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100 outline-none focus:border-cyan-400";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
      <form onSubmit={submit} className="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mb-8">
          <p className="text-xs font-semibold tracking-[0.3em] text-cyan-400">RESCUE GRID</p>
          <h1 className="mt-2 text-3xl font-bold">Command access</h1>
        </div>
        <label className="mb-4 block text-sm text-slate-300">Email
          <input className={`${inputClass} mt-1`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="mb-4 block text-sm text-slate-300">Password
          <input className={`${inputClass} mt-1`} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="mb-4 text-sm text-red-400">{error}</p>}
        <button className="w-full rounded-md bg-cyan-500 py-2.5 font-semibold text-slate-950 hover:bg-cyan-400">Sign in</button>
        <p className="mt-5 text-center text-sm text-slate-400">No access credentials? <Link className="text-cyan-400" to="/register">Register</Link></p>
      </form>
    </main>
  );
}
