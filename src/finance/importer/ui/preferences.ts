import { profileStorage } from "../../../experimental/profile";

const guideKey = "finly-importer-skip-guide";
export const shouldSkipImportGuide = () => profileStorage.getItem(guideKey) === "true";
export const setSkipImportGuide = (skip: boolean) => profileStorage.setItem(guideKey, String(skip));
