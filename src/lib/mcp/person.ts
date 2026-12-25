import type { Role } from "@/lib/menu";
import type { Person } from "./kit/types";

export interface Me extends Person {
  /** users.id, angka seperti di sesi situs. */
  uid: number;
  username: string;
  role: Role;
  desa_id: number | null;
  desa_nama: string | null;
}

/**
 * Di /mcp tidak ada yang menjadi administrator: akun admin diperlakukan sebagai
 * kader tanpa desa, jadi hanya keluarga yang tercatat atas namanya sendiri.
 * Hanya salinannya; database tidak diubah.
 */
export const onDoor = (p: Me, door: "user" | "admin"): Me =>
  door === "user" && p.isAdmin ? { ...p, role: "kader", isAdmin: false, desa_id: null, desa_nama: null } : p;
