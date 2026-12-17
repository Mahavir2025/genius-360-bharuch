import examResult from "./exam-result.json" with { type: "json" };

export const postExamInfo: Readonly<{
  publishedAt: string;
  resultDate: string;
  resultPublicationAt: string;
  answerKeysUrl: string;
  clarificationFormUrl: string;
}> = {
  // Public website activation time. The examination finishes earlier.
  publishedAt: "2026-12-13T13:00:00+05:30",
  resultDate: examResult.date,
  resultPublicationAt: `${examResult.date}T12:15:00+05:30`,
  answerKeysUrl: "https://drive.google.com/drive/folders/1LaML2M6C-7ZIvz4kN7CzthK8ui_VfTwc",
  clarificationFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSf7f528-kiWKZYwMEOcMKYRl2hScb9piSXuXs8jKJqM69b1Gw/viewform?usp=publish-editor",
};
