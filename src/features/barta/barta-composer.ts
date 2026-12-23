import type { KeyboardEvent } from "react";

export function handleBartaQuestionKeyDown(
  event: KeyboardEvent<HTMLTextAreaElement>,
) {
  if (
    event.key !== "Enter" ||
    event.shiftKey ||
    event.repeat ||
    event.nativeEvent.isComposing ||
    event.nativeEvent.keyCode === 229
  ) {
    return;
  }

  const form = event.currentTarget.form;
  if (!form) return;

  event.preventDefault();
  form.requestSubmit();
}
