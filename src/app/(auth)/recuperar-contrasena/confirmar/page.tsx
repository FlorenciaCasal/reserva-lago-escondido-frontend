"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { passwordResetTokenFromFragment, passwordResetUnavailableMessage, validNewPassword } from "@/lib/password-reset";

const schema = yup.object({
  password: yup.string().required("La contraseña es obligatoria").min(8, "Mínimo 8 caracteres")
    .test("bcrypt-bytes", "La contraseña no puede superar 72 bytes UTF-8", (value) => !value || validNewPassword(value)),
  confirmation: yup.string().required("Confirmá la contraseña").oneOf([yup.ref("password")], "Las contraseñas no coinciden"),
});
type Values = yup.InferType<typeof schema>;

export default function ConfirmPasswordResetPage() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: yupResolver(schema) });
  useEffect(() => {
    const raw = passwordResetTokenFromFragment(window.location.hash);
    if (raw) setToken(raw);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    setReady(true);
  }, []);

  async function submit(values: Values) {
    if (!token) return;
    setError("");
    try {
      const response = await fetch("/api/auth/password-reset/confirm", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: values.password }), cache: "no-store",
      });
      if (response.status === 204) {
        window.localStorage.removeItem("auth_token");
        window.localStorage.removeItem("auth_user");
        setToken(null); setDone(true);
      }
      else if (response.status === 400) { setToken(null); setError(passwordResetUnavailableMessage(true)); }
      else if (response.status === 429) setError("Demasiados intentos. Intentá nuevamente en unos minutos.");
      else setError("No se pudo actualizar la contraseña. Intentá nuevamente más tarde.");
    } catch { setError("No se pudo conectar con el servidor. Intentá nuevamente más tarde."); }
  }

  return <main className="min-h-[calc(100dvh-4rem)] bg-gray-800 text-neutral-100 grid place-items-center px-4">
    <section className="w-full max-w-md rounded-2xl border border-neutral-800 bg-neutral-900/90 p-6 sm:p-8 shadow-2xl">
      <h1 className="text-2xl font-semibold">Establecer nueva contraseña</h1>
      {done ? <p role="status" className="mt-4 text-emerald-200">Tu contraseña se actualizó correctamente. Ya podés iniciar sesión con tu nueva contraseña.</p>
        : ready && !token ? <p role={error ? "alert" : undefined} className="mt-4 text-amber-200">{error || passwordResetUnavailableMessage(false)}</p>
          : ready && <form onSubmit={handleSubmit(submit)} className="mt-5 space-y-4" noValidate>
            <div><label htmlFor="password" className="block text-sm text-neutral-300">Nueva contraseña</label>
              <input id="password" type="password" autoComplete="new-password" {...register("password")}
                className="mt-1 w-full rounded-xl bg-neutral-800 border border-neutral-700 px-3 py-2 outline-none focus:border-amber-400" />
              {errors.password && <p className="mt-1 text-sm text-red-300">{errors.password.message}</p>}</div>
            <div><label htmlFor="confirmation" className="block text-sm text-neutral-300">Confirmar nueva contraseña</label>
              <input id="confirmation" type="password" autoComplete="new-password" {...register("confirmation")}
                className="mt-1 w-full rounded-xl bg-neutral-800 border border-neutral-700 px-3 py-2 outline-none focus:border-amber-400" />
              {errors.confirmation && <p className="mt-1 text-sm text-red-300">{errors.confirmation.message}</p>}</div>
            {error && <p role="alert" className="text-red-300">{error}</p>}
            <button type="submit" disabled={isSubmitting} className="w-full rounded-xl bg-white text-neutral-900 py-2 font-semibold disabled:opacity-60">
              {isSubmitting ? "Actualizando…" : "Actualizar contraseña"}</button>
          </form>}
      <div className="mt-5 flex gap-4"><Link href="/recuperar-contrasena" className="text-amber-300 underline hover:text-amber-200">Solicitar otro enlace</Link>
        <Link href="/login" className="text-amber-300 underline hover:text-amber-200">Volver al inicio de sesión</Link></div>
    </section>
  </main>;
}
