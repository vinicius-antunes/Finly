/** Phones and tablets read the QR code. A computer has no camera to point, so it types the code. */
export const isPhone = () => window.matchMedia("(hover: none) and (pointer: coarse)").matches;
