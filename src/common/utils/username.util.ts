import { BadRequestException } from '@nestjs/common';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 30;
export const USERNAME_UNIQUE_INDEX = 'IDX_user_username_unique_lower';
export const USERNAME_TAKEN_MESSAGE =
  'Username sudah digunakan. Silakan pilih username lain.';

export function normalizeUsername(username: unknown): string {
  if (typeof username !== 'string') {
    throw new BadRequestException('Username must be a string.');
  }

  const normalizedUsername = username.trim();
  if (
    normalizedUsername.length < USERNAME_MIN_LENGTH ||
    normalizedUsername.length > USERNAME_MAX_LENGTH
  ) {
    throw new BadRequestException(
      `Username must be between ${USERNAME_MIN_LENGTH} and ${USERNAME_MAX_LENGTH} characters.`,
    );
  }

  return normalizedUsername;
}

export function isUsernameUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const details = error as {
    constraint?: unknown;
    message?: unknown;
    driverError?: unknown;
  };
  const matchesIndex = (candidate: unknown): boolean => {
    if (typeof candidate !== 'object' || candidate === null) {
      return false;
    }

    const candidateDetails = candidate as {
      constraint?: unknown;
      message?: unknown;
    };
    return (
      candidateDetails.constraint === USERNAME_UNIQUE_INDEX ||
      (typeof candidateDetails.message === 'string' &&
        candidateDetails.message.includes(USERNAME_UNIQUE_INDEX))
    );
  };

  return matchesIndex(details) || matchesIndex(details.driverError);
}
