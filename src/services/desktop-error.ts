/**
 * Electron wraps what the main process throws: "Error invoking remote method
 * 'pob:resolve-source': Error: <message>". Only the message is meant for the user.
 */
export function remoteErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "");
}
