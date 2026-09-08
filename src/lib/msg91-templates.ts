/**
 * Hostylia ↔ MSG91 template registry.
 *
 * `dltTemplateId` = Jio/DLT approved ID (when known).
 * `msg91TemplateId` = SMS → Templates ID from MSG91 dashboard (Flow API `template_id`).
 * `variables` must match ##var## names in the live MSG91 template content.
 */
export type Msg91TemplateKey =
  | "STAFF_ACCESS_REVOKED"
  | "ADMISSION_APPROVED"
  | "LATE_ENTRY"
  | "PAY_OVERDUE"
  | "GATE_PASS_APPROVED"
  | "SUB_EXPIRY"
  | "AUTH_LOGIN_OTP";

export type Msg91TemplateDef = {
  name: string;
  senderId: "JEEVJY";
  dltTemplateId: string | null;
  msg91TemplateId: string;
  variables: string[];
  sampleMessage: string;
  status: "Verified by DLT" | "Approved by MSG91";
};

export const MSG91_TEMPLATES: Record<Msg91TemplateKey, Msg91TemplateDef> = {
  AUTH_LOGIN_OTP: {
    name: "AUTH_LOGIN_OTP",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800346384398",
    msg91TemplateId: "6a9eb6ac68ace313a608c543",
    variables: ["otp", "minutes"],
    sampleMessage:
      "Your Hostylia login OTP is ##otp## . Valid for ##minutes## mins. Do not share. - Team Hostylia",
    status: "Verified by DLT",
  },
  SUB_EXPIRY: {
    name: "SUB_EXPIRY",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800139653190",
    msg91TemplateId: "6a9eb68c0eeea3182c08c252",
    variables: ["name", "plan", "expiry_date"],
    sampleMessage:
      "Dear ##name##, your Hostylia ##plan## plan expires on ##expiry_date##. Renew to avoid service interruption. - Hostylia",
    status: "Verified by DLT",
  },
  GATE_PASS_APPROVED: {
    name: "GATE_PASS_APPROVED",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800527478569",
    msg91TemplateId: "6a9eb669278d1571d90577d2",
    variables: ["name", "pass_id", "return_by"],
    sampleMessage:
      "Dear ##name##, gate pass ##pass_id## is approved. Return by ##return_by##. Show QR at gate. - Hostylia",
    status: "Verified by DLT",
  },
  PAY_OVERDUE: {
    name: "PAY_OVERDUE",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800879235198",
    msg91TemplateId: "6a9eb644e9631d930409e4d3",
    variables: ["name", "invoice", "amount", "due_date"],
    sampleMessage:
      "Dear ##name##, hostel fee invoice ##invoice## of Rs ##amount## was due on ##due_date##. Pay via Hostylia app. - Hostylia",
    status: "Verified by DLT",
  },
  LATE_ENTRY: {
    name: "LATE_ENTRY",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800429767977",
    msg91TemplateId: "6a9eb449c0616f3bd4002282",
    variables: ["name", "property", "time"],
    sampleMessage: "Alert: ##name## entered ##property## late at ##time##. - Hostylia",
    status: "Verified by DLT",
  },
  ADMISSION_APPROVED: {
    name: "ADMISSION_APPROVED",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800866628231",
    msg91TemplateId: "6a9e804a6de6fe3702048a43",
    variables: ["name", "admission_id", "hostel"],
    sampleMessage:
      "Dear ##name##, admission ##admission_id## to ##hostel## is approved. Login on Hostylia app. - Hostylia",
    status: "Approved by MSG91",
  },
  STAFF_ACCESS_REVOKED: {
    name: "STAFF_ACCESS_REVOKED",
    senderId: "JEEVJY",
    dltTemplateId: "1277178800172135241",
    msg91TemplateId: "6a9e7796e09cdf3ea905bed2",
    variables: ["name", "property"],
    sampleMessage:
      "Dear ##name##, your Hostylia staff access for ##property## has been revoked. Contact admin if incorrect. - Hostylia",
    status: "Approved by MSG91",
  },
};
