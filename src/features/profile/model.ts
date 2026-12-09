/**
 * Student Profile rules: a pure port of web
 * src/components/student/profile/{fields,format,academic-options}.ts,
 * personal/phone.ts and the draft / validation half of use-student-profile.ts,
 * plus the India Post PIN lookup mapping of src/lib/pincode.functions.ts.
 * No React, no Supabase.
 */
import {
  digitsOnlyCharError,
  dobFieldError,
  emailFieldError,
  mobileNumberError,
  nameCharError,
  notPurelyNumericError,
  optionalNameError,
  pincodeFieldError,
  placeNameError,
  requiredNameError,
  studentSelfProfileSchema,
  type StudentSelfProfileInput,
} from "@/schemas/student-profile";

// ─── Tabs + sections ────────────────────────────────────────────────────────

export const PROFILE_TABS = ["personal", "academic", "kyc", "security"] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];
export function profileTab(value: unknown): ProfileTab {
  return PROFILE_TABS.find((t) => t === value) ?? "personal";
}

export type ProfileSection = "personal" | "academic" | "emergency" | "address";
export const PROFILE_SECTIONS: readonly ProfileSection[] = ["personal", "academic", "emergency", "address"];
export function profileSection(value: unknown): ProfileSection | null {
  return PROFILE_SECTIONS.find((s) => s === value) ?? null;
}

export type ProfileFieldName =
  | "fullName"
  | "dateOfBirth"
  | "gender"
  | "phone"
  | "email"
  | "bloodGroup"
  | "academicInstitute"
  | "courseName"
  | "academicYear"
  | "emergencyContactName"
  | "emergencyContactNumber"
  | "addrLine1"
  | "addrCity"
  | "addrState"
  | "addrPincode";

export const PROFILE_SECTION_FIELDS: Readonly<Record<ProfileSection, readonly ProfileFieldName[]>> = {
  personal: ["fullName", "dateOfBirth", "gender", "phone", "email", "bloodGroup"],
  academic: ["academicInstitute", "courseName", "academicYear"],
  emergency: ["emergencyContactName", "emergencyContactNumber"],
  // PIN first: entering it fills City and State (web).
  address: ["addrPincode", "addrCity", "addrState", "addrLine1"],
};

/** Schema issue path per field ("address.city", …), web `PROFILE_FIELD_META.errorKey`. */
export const PROFILE_FIELD_ERROR_KEY: Readonly<Record<ProfileFieldName, string>> = {
  fullName: "full_name",
  dateOfBirth: "date_of_birth",
  gender: "gender",
  phone: "phone",
  email: "email",
  bloodGroup: "blood_group",
  academicInstitute: "academic_institute",
  courseName: "course_name",
  academicYear: "academic_year",
  emergencyContactName: "emergency_contact_name",
  emergencyContactNumber: "emergency_contact_number",
  addrLine1: "address.line1",
  addrCity: "address.city",
  addrState: "address.state",
  addrPincode: "address.pincode",
};

/** Web max lengths (inputs). Phone fields grow to fit a saved "+91…" value. */
export const PROFILE_FIELD_MAX: Readonly<Record<ProfileFieldName, number | null>> = {
  fullName: 120,
  dateOfBirth: null,
  gender: null,
  phone: 10,
  email: 255,
  bloodGroup: null,
  academicInstitute: 160,
  courseName: 160,
  academicYear: 40,
  emergencyContactName: 120,
  emergencyContactNumber: 10,
  addrLine1: 200,
  addrCity: 80,
  addrState: 80,
  addrPincode: 6,
};

export const PROFILE_FIELD_NAMES = Object.keys(PROFILE_FIELD_ERROR_KEY) as ProfileFieldName[];

// ─── Address ────────────────────────────────────────────────────────────────

export interface ProfileAddress {
  line1: string;
  city: string;
  state: string;
  pincode: string;
}

/** `profiles.address` jsonb ({ line1, city, state, pincode }); null when absent. */
export function parseProfileAddress(value: unknown): ProfileAddress | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const read = (key: string): string => {
    const v: unknown = (value as Record<string, unknown>)[key];
    return typeof v === "string" ? v : "";
  };
  return { line1: read("line1"), city: read("city"), state: read("state"), pincode: read("pincode") };
}

export function formatProfileAddress(addr: ProfileAddress | null): string | null {
  if (!addr) return null;
  return [addr.line1, addr.city, addr.state, addr.pincode].map((p) => p.trim()).filter(Boolean).join(", ") || null;
}

// ─── Draft ──────────────────────────────────────────────────────────────────

export type ProfileDraft = Record<ProfileFieldName, string>;

export interface ProfileStudentRecord {
  full_name: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  academic_institute: string | null;
  course_name: string | null;
  academic_year: string | null;
}

export interface ProfileExtraRecord {
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_number: string | null;
  address: unknown;
}

export function draftFromRecords(s: ProfileStudentRecord, p: ProfileExtraRecord): ProfileDraft {
  const addr = parseProfileAddress(p.address);
  return {
    fullName: s.full_name ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    dateOfBirth: s.date_of_birth ?? "",
    gender: s.gender ?? "",
    academicInstitute: s.academic_institute ?? "",
    courseName: s.course_name ?? "",
    academicYear: s.academic_year ?? "",
    bloodGroup: p.blood_group ?? "",
    emergencyContactName: p.emergency_contact_name ?? "",
    emergencyContactNumber: p.emergency_contact_number ?? "",
    addrLine1: addr?.line1 ?? "",
    addrCity: addr?.city ?? "",
    addrState: addr?.state ?? "",
    addrPincode: addr?.pincode ?? "",
  };
}

/** Live (typing) check per field; null = none (pickers, year, street). Web LIVE_FIELD_CHECK. */
export const LIVE_FIELD_CHECK: Readonly<Record<ProfileFieldName, ((value: string) => string | null) | null>> = {
  fullName: (v) => nameCharError(v) ?? requiredNameError(v),
  dateOfBirth: (v) => dobFieldError(v),
  gender: null,
  phone: (v) => digitsOnlyCharError(v) ?? mobileNumberError(v, true),
  email: (v) => emailFieldError(v),
  bloodGroup: null,
  academicInstitute: (v) => notPurelyNumericError(v, "institute"),
  courseName: (v) => notPurelyNumericError(v, "course"),
  academicYear: null,
  emergencyContactName: (v) => nameCharError(v) ?? optionalNameError(v),
  emergencyContactNumber: (v) => digitsOnlyCharError(v) ?? mobileNumberError(v, false),
  addrLine1: null,
  addrCity: (v) => nameCharError(v) ?? placeNameError(v),
  addrState: (v) => nameCharError(v) ?? placeNameError(v),
  addrPincode: (v) => digitsOnlyCharError(v) ?? pincodeFieldError(v),
};

/** Checks applied at save only to fields that CHANGED from the loaded value (web). */
const CHANGED_FIELD_CHECK: Partial<Record<ProfileFieldName, (value: string) => string | null>> = {
  fullName: requiredNameError,
  emergencyContactName: optionalNameError,
  phone: (v) => mobileNumberError(v, true),
  emergencyContactNumber: (v) => mobileNumberError(v, false),
  addrCity: placeNameError,
  addrState: placeNameError,
  addrPincode: pincodeFieldError,
  email: emailFieldError,
  academicInstitute: (v) => notPurelyNumericError(v, "institute"),
  courseName: (v) => notPurelyNumericError(v, "course"),
};

export type ProfileValidation =
  | { ok: true; data: StudentSelfProfileInput }
  | { ok: false; errors: Record<string, string> };

/**
 * Web `save.mutationFn` validation: the schema over EVERY field, then the
 * stricter checks on fields that changed from `original`, so a legacy value
 * never blocks saving an unrelated section. Errors are keyed by schema path.
 */
export function validateProfileDraft(draft: ProfileDraft, original: ProfileDraft): ProfileValidation {
  const parsed = studentSelfProfileSchema.safeParse({
    full_name: draft.fullName,
    phone: draft.phone,
    email: draft.email,
    date_of_birth: draft.dateOfBirth,
    gender: draft.gender || undefined,
    academic_institute: draft.academicInstitute,
    course_name: draft.courseName,
    academic_year: draft.academicYear,
    blood_group: draft.bloodGroup || undefined,
    emergency_contact_name: draft.emergencyContactName,
    emergency_contact_number: draft.emergencyContactNumber,
    address: {
      line1: draft.addrLine1,
      city: draft.addrCity,
      state: draft.addrState,
      pincode: draft.addrPincode,
    },
  });
  const errors: Record<string, string> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!(key in errors)) errors[key] = issue.message;
    }
  }
  for (const name of PROFILE_FIELD_NAMES) {
    const check = CHANGED_FIELD_CHECK[name];
    if (!check || draft[name] === original[name]) continue;
    const err = check(draft[name]);
    if (err) errors[PROFILE_FIELD_ERROR_KEY[name]] = err;
  }
  if (Object.keys(errors).length > 0 || !parsed.success) return { ok: false, errors };
  return { ok: true, data: parsed.data };
}

/** The `students` and `profiles` updates web writes on save (every field, photo untouched). */
export function profileWritePayload(d: StudentSelfProfileInput) {
  const hasAddress = !!d.address && Object.values(d.address).some((v) => !!v);
  return {
    student: {
      full_name: d.full_name,
      phone: d.phone,
      email: d.email || null,
      date_of_birth: d.date_of_birth || null,
      gender: d.gender || null,
      academic_institute: d.academic_institute || null,
      course_name: d.course_name || null,
      academic_year: d.academic_year || null,
    },
    profile: {
      full_name: d.full_name,
      phone: d.phone,
      email: d.email || null,
      date_of_birth: d.date_of_birth || null,
      gender: d.gender || null,
      blood_group: d.blood_group || null,
      emergency_contact_name: d.emergency_contact_name || null,
      emergency_contact_number: d.emergency_contact_number || null,
      address: hasAddress && d.address
        ? {
            line1: d.address.line1 ?? "",
            city: d.address.city ?? "",
            state: d.address.state ?? "",
            pincode: d.address.pincode ?? "",
          }
        : null,
    },
  };
}

/** Fields shown in a section's form: its own, plus any other field with an error (web visibleFields). */
export function visibleFields(section: ProfileSection, errors: Record<string, string>): ProfileFieldName[] {
  const own = PROFILE_SECTION_FIELDS[section];
  const extra = PROFILE_FIELD_NAMES.filter(
    (name) => !own.includes(name) && errors[PROFILE_FIELD_ERROR_KEY[name]] !== undefined,
  );
  return [...own, ...extra];
}

// ─── Display helpers ────────────────────────────────────────────────────────

const INDIAN_MOBILE_DIGITS_RE = /^(?:91)?([6-9]\d{9})$/;

function indianMobileDigits(value: string): string | null {
  const match = INDIAN_MOBILE_DIGITS_RE.exec(value.replace(/\D/g, ""));
  return match?.[1] ?? null;
}

/** "+91 98765 43210"; unrecognised values trimmed; empty → null (web formatIndianMobile). */
export function formatIndianMobile(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const digits = indianMobileDigits(trimmed);
  return digits ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : trimmed;
}

/** "tel:+919876543210", or null when not dialable (web telHref). */
export function telHref(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const digits = indianMobileDigits(trimmed);
  if (digits) return `tel:+91${digits}`;
  const dialable = trimmed.replace(/[^\d+]/g, "");
  return /^\+?\d{3,15}$/.test(dialable) ? `tel:${dialable}` : null;
}

/** students.status values (students_status_check). */
export const STUDENT_STATUSES = ["ACTIVE", "APPLICANT", "VERIFIED", "NOTICE_GIVEN", "MOVED_OUT", "ARCHIVED", "REJECTED"] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];
export function studentStatus(value: string): StudentStatus | null {
  return STUDENT_STATUSES.find((s) => s === value) ?? null;
}

// ─── Academic options (web academic-options.ts) ─────────────────────────────

export const COURSE_SUGGESTIONS: readonly string[] = [
  "JEE Main",
  "JEE Main + Advanced",
  "NEET-UG",
  "NEET-PG",
  "AIIMS / JIPMER preparation",
  "KVPY / Olympiad preparation",
  "Foundation (Class 8–10)",
  "Class 11 (Science – PCM)",
  "Class 11 (Science – PCB)",
  "Class 12 (Science – PCM)",
  "Class 12 (Science – PCB)",
  "Class 11 (Commerce)",
  "Class 12 (Commerce)",
  "Class 11 (Arts / Humanities)",
  "Class 12 (Arts / Humanities)",
  "UPSC Civil Services (CSE)",
  "State PSC",
  "SSC CGL",
  "SSC CHSL",
  "Banking (IBPS / SBI PO & Clerk)",
  "RBI Grade B",
  "Railways (RRB NTPC / Group D)",
  "Defence (NDA / CDS / AFCAT)",
  "CAT / MBA entrance",
  "CLAT / Law entrance",
  "CUET-UG",
  "GATE",
  "CA Foundation",
  "CA Intermediate",
  "CA Final",
  "CS (Company Secretary)",
  "CMA",
  "NIFT / NID design entrance",
  "IELTS / TOEFL / GRE",
  "B.Tech / B.E.",
  "MBBS",
  "BDS",
  "B.Pharm",
  "B.Sc Nursing",
  "BAMS",
  "BHMS",
  "B.Sc",
  "B.Sc (Computer Science)",
  "BCA",
  "B.Com",
  "B.Com (Hons)",
  "BBA",
  "BA",
  "BA (Hons)",
  "BA LLB",
  "LLB",
  "B.Arch",
  "B.Des",
  "B.Ed",
  "BHM (Hotel Management)",
  "BJMC (Journalism)",
  "M.Tech / M.E.",
  "MBA",
  "PGDM",
  "MCA",
  "M.Sc",
  "M.Com",
  "MA",
  "LLM",
  "MD / MS",
  "M.Pharm",
  "M.Ed",
  "PhD",
  "Diploma (Polytechnic)",
  "ITI",
  "D.Pharm",
  "D.El.Ed",
];

/** Up to `limit` course suggestions for `query` (prefix matches first, then substring). */
export function matchCourses(query: string, limit = 8): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return COURSE_SUGGESTIONS.slice(0, limit);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const course of COURSE_SUGGESTIONS) {
    const c = course.toLowerCase();
    if (c === q) continue;
    if (c.startsWith(q)) starts.push(course);
    else if (c.includes(q) || c.replace(/[^a-z0-9]/g, "").includes(q.replace(/[^a-z0-9]/g, ""))) contains.push(course);
  }
  return [...starts, ...contains].slice(0, limit);
}

/**
 * Academic years newest first: two ahead down to five back ("2027-28" …).
 * From June the current calendar year starts a new batch. A saved value
 * outside the range is kept as its own first option (web).
 */
export function academicYearOptions(now: Date = new Date(), current = ""): string[] {
  const currentStart = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1;
  const years: string[] = [];
  for (let start = currentStart + 2; start >= currentStart - 5; start--) {
    years.push(`${start}-${String((start + 1) % 100).padStart(2, "0")}`);
  }
  const saved = current.trim();
  return saved && !years.includes(saved) ? [saved, ...years] : years;
}

// ─── PIN code lookup (web pincode.functions.ts) ─────────────────────────────

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;

const norm = (v: string) => v.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");

const STATE_ALIASES: Readonly<Record<string, string>> = {
  chattisgarh: "Chhattisgarh",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  uttaranchal: "Uttarakhand",
  newdelhi: "Delhi",
  nctofdelhi: "Delhi",
  dadraandnagarhaveli: "Dadra and Nagar Haveli and Daman and Diu",
  damananddiu: "Dadra and Nagar Haveli and Daman and Diu",
  andamanandnicobar: "Andaman and Nicobar Islands",
  jammuandkashmir: "Jammu and Kashmir",
};

export function matchState(raw: string | undefined): string | null {
  if (!raw) return null;
  const key = norm(raw);
  return STATE_ALIASES[key] ?? INDIAN_STATES.find((s) => norm(s) === key) ?? null;
}

const CITY_ALIASES: Readonly<Record<string, string>> = {
  Bangalore: "Bengaluru",
  "Bangalore Urban": "Bengaluru",
  "Bengaluru Urban": "Bengaluru",
  Gurgaon: "Gurugram",
  Mysore: "Mysuru",
  Mangalore: "Mangaluru",
  "Dakshina Kannada": "Mangaluru",
  Allahabad: "Prayagraj",
  Belgaum: "Belagavi",
  Gulbarga: "Kalaburagi",
  Shimoga: "Shivamogga",
  Tumkur: "Tumakuru",
  Calcutta: "Kolkata",
  Trivandrum: "Thiruvananthapuram",
  Ernakulam: "Kochi",
  "Gautam Buddha Nagar": "Noida",
};

export const PIN_LOOKUP_RE = /^[1-9]\d{5}$/;

export interface PincodeLookup {
  found: boolean;
  city: string | null;
  state: string | null;
  /** The service could not be reached (type city and state by hand). */
  unavailable?: boolean;
}

/** India Post's `[{ Status, PostOffice: [{ District, State }] }]` → district + state. */
export function parsePincodeResponse(body: unknown): PincodeLookup {
  const first: unknown = Array.isArray(body) ? body[0] : null;
  if (typeof first !== "object" || first === null) return { found: false, city: null, state: null };
  const rec = first as { Status?: unknown; PostOffice?: unknown };
  const offices = rec.Status === "Success" && Array.isArray(rec.PostOffice) ? rec.PostOffice : [];
  const office: unknown = offices[0];
  if (typeof office !== "object" || office === null) return { found: false, city: null, state: null };
  const o = office as { District?: unknown; State?: unknown };
  const district = typeof o.District === "string" ? o.District.trim() : "";
  return {
    found: true,
    city: district ? (CITY_ALIASES[district] ?? district) : null,
    state: matchState(typeof o.State === "string" ? o.State : undefined),
  };
}
