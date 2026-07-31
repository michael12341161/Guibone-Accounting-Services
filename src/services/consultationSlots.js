import { api } from "./api";
import {
  normalizeBlockedConsultationSlots,
  normalizeConsultationSlots,
} from "../utils/consultationSlots";

export async function fetchConsultationSlots(config = {}) {
  const response = await api.get("consultation_slot_settings.php", config);

  return {
    ...response,
    data: {
      ...response.data,
      slots: normalizeConsultationSlots(response?.data?.slots),
      blocked: normalizeBlockedConsultationSlots(response?.data?.blocked),
      archived: normalizeConsultationSlots(response?.data?.archived),
    },
  };
}

export async function saveConsultationSlots(
  { slots, blocked, archived },
  config = {}
) {
  const normalizedSlots = normalizeConsultationSlots(slots);
  const liveTimes = new Set(normalizedSlots.map((slot) => slot.time));

  const response = await api.post(
    "consultation_slot_settings.php",
    {
      slots: normalizedSlots,
      blocked: normalizeBlockedConsultationSlots(blocked),
      // A time is either offered to clients or archived, never both.
      archived: normalizeConsultationSlots(archived).filter(
        (slot) => !liveTimes.has(slot.time)
      ),
    },
    config
  );

  return {
    ...response,
    data: {
      ...response.data,
      slots: normalizeConsultationSlots(response?.data?.slots),
      blocked: normalizeBlockedConsultationSlots(response?.data?.blocked),
      archived: normalizeConsultationSlots(response?.data?.archived),
    },
  };
}
