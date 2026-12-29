import { Car, Gift, GraduationCap, House, PiggyBank, Plane, ShieldCheck, Smartphone, type LucideIcon } from "lucide-react";
import type { PigIcon } from "./model";

/** What the money is for. The category is the one the goal gets in Planejamentos. */
export const pigKinds: Record<PigIcon, { label: string; category: string; icon: LucideIcon }> = {
  travel: { label: "Viagem", category: "Viagem", icon: Plane },
  reserve: { label: "Reserva", category: "Reserva", icon: ShieldCheck },
  home: { label: "Casa", category: "Casa", icon: House },
  car: { label: "Carro", category: "Veículo", icon: Car },
  device: { label: "Eletrônico", category: "Eletrônicos", icon: Smartphone },
  study: { label: "Estudo", category: "Estudos", icon: GraduationCap },
  gift: { label: "Presente", category: "Presente", icon: Gift },
  other: { label: "Outro", category: "Outros", icon: PiggyBank },
};
export const iconFor = (category: string) =>
  (Object.keys(pigKinds) as PigIcon[]).find(id => pigKinds[id].category === category) ?? "other";
