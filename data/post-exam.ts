import examResult from "./exam-result.json" with { type: "json" };

export const postExamInfo: Readonly<{
  completedAt: string;
  resultDate: string;
  answerKeysUrl: string;
  clarificationFormUrl: string;
}> = {
  completedAt: "2026-12-13T12:00:00+05:30",
  resultDate: examResult.date,
  answerKeysUrl: "https://drive.google.com/drive/folders/1LaML2M6C-7ZIvz4kN7CzthK8ui_VfTwc",
  clarificationFormUrl: "https://docs.google.com/forms/d/e/1FAIpQLSf7f528-kiWKZYwMEOcMKYRl2hScb9piSXuXs8jKJqM69b1Gw/viewform?usp=publish-editor",
};
