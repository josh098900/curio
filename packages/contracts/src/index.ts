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
  BIO,
  checkBio,
  checkCountry,
  checkDisplayName,
  checkLanguages,
  checkPhoto,
  COUNTRY_CODES,
  DISPLAY_NAME,
  isPhotoPath,
  LANGUAGE_CODES,
  MAX_LANGUAGES,
  nextPhotoPath,
  PROFILE_MESSAGES,
  PHOTO_MAX_BYTES,
  photoMessage,
  TERMS_VERSION,
} from "./profile";
export type { PhotoType } from "./profile";
export {
  ACTIVITY_MESSAGES,
  AREA_LABEL,
  CANCEL_REASON,
  CATEGORIES,
  checkActivity,
  checkActivityChanges,
  checkCancelReason,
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
  UpdateActivityArgs,
} from "./activity";
export { checkHostel, HOSTEL_ALREADY_PENDING, HOSTEL_MESSAGES } from "./hostel";
export type { HostelApplication, HostelDetails, HostelField } from "./hostel";
export { checkText, countCharacters } from "./text";
export { isPoint } from "./location";
export type { Point } from "./location";
export type {
  ActivityDetails,
  ActivityStatus,
  NearbyActivity,
  PersonGoing,
  Plan,
} from "./public-activity";
export { VERIFICATION_MESSAGES } from "./verification";
