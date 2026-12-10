export function passwordResetTokenFromFragment(fragment: string): string | null {
  const token = new URLSearchParams(fragment.replace(/^#/, "")).get("token");
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function validNewPassword(value: string): boolean {
  return value.length >= 8 && value.length <= 128 && new TextEncoder().encode(value).length <= 72;
}

export function passwordResetUnavailableMessage(rejectedByBackend: boolean): string {
  return rejectedByBackend
    ? "Este enlace de recuperación ya fue utilizado, venció o no es válido. Solicitá uno nuevo para recuperar tu contraseña."
    : "El enlace no está disponible en esta página. Abrí nuevamente el correo recibido o solicitá otro enlace.";
}
