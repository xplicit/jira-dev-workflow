export function formatCommitMessage(template: string, issueKey: string, message: string): string {
  if (message.startsWith(`${issueKey} `) || message === issueKey) {
    return message;
  }

  return template
    .replaceAll("{issueKey}", issueKey)
    .replaceAll("{message}", message)
    .trim();
}
