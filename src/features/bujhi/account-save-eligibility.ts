import type {ExtractedReportField} from "./types";
import {isHemoglobinLabel} from "./validation";
/** Keep the existing original-Hb persistence contract after inline name correction. */
export function accountSaveEligible(original:ExtractedReportField,reviewed?:ExtractedReportField){
 return isHemoglobinLabel(original.label)&&(!reviewed||isHemoglobinLabel(reviewed.label)&&reviewed.reviewStatus!=="rejected");
}
