export function parseAllowedUserIds(value = process.env.ALLOWED_USER_IDS) {
    return new Set(
        (value || '')
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean)
    );
}

export function isAllowedUser(userId) {
    if (userId === undefined || userId === null) return false;
    return parseAllowedUserIds().has(String(userId));
}
