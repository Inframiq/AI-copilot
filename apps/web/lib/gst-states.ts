/**
 * States and union territories of India by GST code: the buyer picks theirs
 * at checkout, and it decides the tax (the user, 2026-12-18: Andhra Pradesh
 * pays CGST + SGST, every other state IGST). The same list as STATES in
 * apps/api/app/core/invoicing.py; a test there fails if they drift apart.
 */
export const GST_STATES: ReadonlyArray<{ code: string; name: string }> = [
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "18", name: "Assam" },
  { code: "10", name: "Bihar" },
  { code: "04", name: "Chandigarh" },
  { code: "22", name: "Chhattisgarh" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "07", name: "Delhi" },
  { code: "30", name: "Goa" },
  { code: "24", name: "Gujarat" },
  { code: "06", name: "Haryana" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "01", name: "Jammu and Kashmir" },
  { code: "20", name: "Jharkhand" },
  { code: "29", name: "Karnataka" },
  { code: "32", name: "Kerala" },
  { code: "38", name: "Ladakh" },
  { code: "31", name: "Lakshadweep" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "27", name: "Maharashtra" },
  { code: "14", name: "Manipur" },
  { code: "17", name: "Meghalaya" },
  { code: "15", name: "Mizoram" },
  { code: "13", name: "Nagaland" },
  { code: "21", name: "Odisha" },
  { code: "97", name: "Other Territory" },
  { code: "34", name: "Puducherry" },
  { code: "03", name: "Punjab" },
  { code: "08", name: "Rajasthan" },
  { code: "11", name: "Sikkim" },
  { code: "33", name: "Tamil Nadu" },
  { code: "36", name: "Telangana" },
  { code: "16", name: "Tripura" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "05", name: "Uttarakhand" },
  { code: "19", name: "West Bengal" },
];

/** The supplier's own state: CGST + SGST here, IGST anywhere else. */
export const HOME_STATE = "37";

/** Vercel's region header (ISO 3166-2:IN, without "IN-") to a GST code,
 * to pre-fill checkout's state. Old and new codes both listed. */
export const ISO_TO_GST: Readonly<Record<string, string>> = {
  AN: "35", AP: "37", AR: "12", AS: "18", BR: "10", CH: "04", CT: "22", CG: "22",
  DH: "26", DN: "26", DD: "26", DL: "07", GA: "30", GJ: "24", HR: "06", HP: "02",
  JK: "01", JH: "20", KA: "29", KL: "32", LA: "38", LD: "31", MP: "23", MH: "27",
  MN: "14", ML: "17", MZ: "15", NL: "13", OR: "21", OD: "21", PY: "34", PB: "03",
  RJ: "08", SK: "11", TN: "33", TG: "36", TS: "36", TR: "16", UP: "09", UT: "05",
  UK: "05", WB: "19",
};

/** The tax lines for a rupee total's GST: CGST + SGST in HOME_STATE, IGST
 * elsewhere, split as the invoice splits it. */
export function gstLines(gst: number, state: string): { label: string; amount: number }[] {
  if (state !== HOME_STATE) return [{ label: "IGST (18%)", amount: gst }];
  const cgst = Math.floor(gst / 2);
  return [
    { label: "CGST (9%)", amount: cgst },
    { label: "SGST (9%)", amount: gst - cgst },
  ];
}
