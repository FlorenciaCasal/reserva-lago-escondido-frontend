import { formSchema } from "@/schemas/formSchema";
import type { UserRole } from "@/lib/admin-access";
import { validNewPassword } from "@/lib/password-reset";

export type UserFields = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  role: UserRole;
};

function validFields(fields: UserFields): boolean {
  const values = { nombre: fields.firstName, apellido: fields.lastName, correo: fields.email, telefono: fields.phone ?? "" };
  try {
    formSchema.validateSyncAt("nombre", values);
    formSchema.validateSyncAt("apellido", values);
    formSchema.validateSyncAt("correo", values);
    if (values.telefono) formSchema.validateSyncAt("telefono", values);
    return true;
  } catch {
    return false;
  }
}

export function canCreateUser(fields: UserFields, password: string): boolean {
  return validFields(fields) && validNewPassword(password);
}

export function canSaveUserChanges(original: UserFields, current: UserFields): boolean {
  if (!validFields(current)) return false;
  return original.firstName.trim() !== current.firstName.trim()
    || original.lastName.trim() !== current.lastName.trim()
    || original.email.trim().toLowerCase() !== current.email.trim().toLowerCase()
    || (original.phone ?? "") !== (current.phone ?? "")
    || original.role !== current.role;
}
