export function getConnectionDisplayName(connection: ToolBoxAPI.DataverseConnection): string {
  const name = connection.name?.trim();
  if (name) {
    return name;
  }

  try {
    const hostname = new URL(connection.url).hostname;
    return hostname || 'Unknown environment';
  } catch {
    return 'Unknown environment';
  }
}

export function getConnectionEnvironmentLabel(
  connection: ToolBoxAPI.DataverseConnection,
): string {
  return connection.environment || 'Unknown classification';
}
