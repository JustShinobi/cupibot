export interface ImmutableBootEnv {
  readonly appImagePath: string | undefined;
  readonly portableExePath: string | undefined;
  readonly updateRepoOverride: string | undefined;
  readonly autoUpdateCheck: string | undefined;
}

export const BOOT_ENV: ImmutableBootEnv = Object.freeze({
  appImagePath: process.env.APPIMAGE,
  portableExePath: process.env.PORTABLE_EXECUTABLE_FILE,
  updateRepoOverride: process.env.CUPIBOT_UPDATE_REPO,
  autoUpdateCheck: process.env.AUTO_UPDATE_CHECK,
});
