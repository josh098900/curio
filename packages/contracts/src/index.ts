// The contract both clients share: generated database types, validation rules and error codes.
// Each arrives with the task that needs it.
export type {
  CompositeTypes,
  Database,
  Enums,
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from "./database.types";
export {
  ERROR_CODES,
  ERROR_MESSAGES,
  FIELD_RULE_MESSAGES,
  HTTP_STATUS,
  isErrorCode,
  parseApiError,
} from "./errors";
export type { ApiError, ErrorCode, FieldRule } from "./errors";
export { checkCode, checkEmail, SIGN_IN_MESSAGES } from "./sign-in";
export {
  checkBio,
  checkCountry,
  checkDisplayName,
  checkLanguages,
  checkPhoto,
  COUNTRY_CODES,
  LANGUAGE_CODES,
  MAX_LANGUAGES,
  nextPhotoPath,
  PROFILE_MESSAGES,
  PHOTO_MAX_BYTES,
  PHOTO_NAMES,
  photoMessage,
  TERMS_VERSION,
} from "./profile";
export type { PhotoType } from "./profile";
export {
  ACTIVITY_MESSAGES,
  AREA_LABEL,
  CATEGORIES,
  checkActivity,
  DESCRIPTION,
  GROUP_SIZE,
  isTimeZone,
  isUuid,
  MEETING_NOTE,
  messagesOf,
  TITLE,
  zonedTime,
} from "./activity";
export type {
  ActivityField,
  ActivityInput,
  ActivityProblem,
  CreateActivityArgs,
} from "./activity";
export { checkHostel, HOSTEL_ALREADY_PENDING, HOSTEL_MESSAGES } from "./hostel";
export type { HostelApplication, HostelDetails, HostelField } from "./hostel";
export {
  checkText,
  countCharacters,
  hasNoHiddenCharacters,
  toStoredText,
} from "./text";
export type { TextRule, TextVerdict } from "./text";
export { isPoint } from "./location";
export type { Point } from "./location";
export type {
  ActivityDetails,
  ActivityStatus,
  ActivitySummary,
  NearbyActivity,
  PersonGoing,
  Plan,
} from "./public-activity";
export { VERIFICATION_MESSAGES } from "./verification";
