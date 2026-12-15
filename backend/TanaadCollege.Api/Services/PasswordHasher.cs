using System;
using System.Security.Cryptography;
using System.Text;

namespace TanaadCollege.Api.Services
{
    public static class PasswordHasher
    {
        private const string Prefix = "pbkdf2-sha256";
        private const int Iterations = 600_000;
        private const int MinIterations = 1;
        private const int MaxIterations = 2_000_000;
        private const int SaltSizeBytes = 16;
        private const int MinSaltSizeBytes = 8;
        private const int MaxSaltSizeBytes = 64;
        private const int HashSizeBytes = 32;

        public static string Hash(string password)
        {
            // Passwords may legitimately contain spaces; reject only
            // null/empty or all-whitespace values.
            if (string.IsNullOrWhiteSpace(password))
                throw new ArgumentException("Password must not be empty.", nameof(password));

            var salt = RandomNumberGenerator.GetBytes(SaltSizeBytes);
            var hash = Rfc2898DeriveBytes.Pbkdf2(
                password,
                salt,
                Iterations,
                HashAlgorithmName.SHA256,
                HashSizeBytes);

            return string.Join('$',
                Prefix,
                Iterations.ToString(),
                Convert.ToBase64String(salt),
                Convert.ToBase64String(hash));
        }

        public static bool Verify(string password, string storedHash, out bool needsRehash)
        {
            needsRehash = false;
            if (string.IsNullOrEmpty(password) || string.IsNullOrEmpty(storedHash))
                return false;

            var parts = storedHash.Split('$');
            if (parts.Length == 4 && parts[0] == Prefix)
            {
                // Reject malformed/DoS-grade parameters before doing any work:
                // iteration count must be sane, salt 8..64 bytes, and the
                // derived hash exactly 32 bytes (no truncated hashes).
                if (!int.TryParse(parts[1], out var iterations)
                    || iterations < MinIterations
                    || iterations > MaxIterations)
                    return false;

                try
                {
                    var salt = Convert.FromBase64String(parts[2]);
                    var expected = Convert.FromBase64String(parts[3]);
                    if (salt.Length < MinSaltSizeBytes || salt.Length > MaxSaltSizeBytes)
                        return false;
                    if (expected.Length != HashSizeBytes)
                        return false;

                    var actual = Rfc2898DeriveBytes.Pbkdf2(
                        password,
                        salt,
                        iterations,
                        HashAlgorithmName.SHA256,
                        HashSizeBytes);

                    var valid = CryptographicOperations.FixedTimeEquals(actual, expected);
                    needsRehash = valid
                        && (iterations < Iterations
                            || salt.Length != SaltSizeBytes
                            || expected.Length != HashSizeBytes);
                    return valid;
                }
                catch (FormatException)
                {
                    return false;
                }
                catch (ArgumentException)
                {
                    return false;
                }
            }

            // A value that claims to be our format but is malformed must not
            // fall through to the legacy comparison.
            if (storedHash.StartsWith(Prefix + "$", StringComparison.Ordinal))
                return false;

            // Backward compatibility for databases created by the original
            // unsalted SHA-256 seeder. A successful login upgrades the hash.
            using var sha = SHA256.Create();
            var legacyHash = Convert.ToBase64String(
                sha.ComputeHash(Encoding.UTF8.GetBytes(password)));
            var legacyValid = CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(legacyHash),
                Encoding.UTF8.GetBytes(storedHash));
            needsRehash = legacyValid;
            return legacyValid;
        }
    }
}
