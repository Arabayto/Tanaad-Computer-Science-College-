using System;
using System.Linq;

namespace TanaadCollege.Api.Services
{
    /// <summary>
    /// Shared row rules for student bulk upload, kept pure so the CSV
    /// preview (client) and the import endpoint (server) agree and the
    /// rules are unit-testable without a database.
    /// </summary>
    public static class BulkImportRules
    {
        // Same method list the fee ledger accepts (Record Payment).
        public static readonly string[] AllowedMethods =
            { "Cash", "Zaad", "E-Dahab", "Bank Transfer", "Card", "Other" };

        /// <summary>
        /// Phone identity for duplicate detection: digits only, Somali
        /// country code and trunk zero removed, so "+252 63 400 0000",
        /// "0634000000" and "634000000" are the same phone.
        /// </summary>
        public static string NormalizePhone(string? phone)
        {
            var digits = new string((phone ?? string.Empty).Where(char.IsDigit).ToArray());
            if (digits.StartsWith("252") && digits.Length > 9)
                digits = digits.Substring(3);
            return digits.TrimStart('0');
        }

        public static string NormalizeName(string? name) =>
            string.Join(" ", (name ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
                .ToUpperInvariant();

        /// <summary>Blank when omitted, or Male/Female from Male, Female, M, F. Null when invalid.</summary>
        public static string? CanonicalGender(string? gender)
        {
            var value = (gender ?? string.Empty).Trim();
            if (value.Length == 0) return string.Empty;
            if (value.Equals("Male", StringComparison.OrdinalIgnoreCase) ||
                value.Equals("M", StringComparison.OrdinalIgnoreCase))
                return "Male";
            if (value.Equals("Female", StringComparison.OrdinalIgnoreCase) ||
                value.Equals("F", StringComparison.OrdinalIgnoreCase))
                return "Female";
            return null;
        }

        /// <summary>
        /// Canonical payment method; blank means Cash (the Register
        /// default). Null when the value is not a known method.
        /// </summary>
        public static string? CanonicalMethod(string? method)
        {
            var value = (method ?? string.Empty).Trim();
            if (value.Length == 0) return "Cash";
            foreach (var candidate in AllowedMethods)
            {
                if (string.Equals(candidate, value, StringComparison.OrdinalIgnoreCase))
                    return candidate;
            }
            // Common spreadsheet spellings.
            if (value.Equals("E Dahab", StringComparison.OrdinalIgnoreCase) ||
                value.Equals("EDahab", StringComparison.OrdinalIgnoreCase))
                return "E-Dahab";
            if (value.Equals("Bank", StringComparison.OrdinalIgnoreCase) ||
                value.Equals("Transfer", StringComparison.OrdinalIgnoreCase))
                return "Bank Transfer";
            return null;
        }

        public static bool HasAtMostTwoDecimals(decimal value) =>
            value == Math.Round(value, 2);
    }
}
