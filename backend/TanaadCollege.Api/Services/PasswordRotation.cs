using System;
using System.Linq;
using Microsoft.EntityFrameworkCore;
using TanaadCollege.Api.Data;
using TanaadCollege.Api.Models;

namespace TanaadCollege.Api.Services
{
    // One-time Manager/Cashier password rotation (Mubarik,
    // 2026-12-17: "change the passwords it's easy to gues").
    //
    // Safety contract, mirroring ProductionReset:
    // - No TANAAD_PASSWORD_ROTATION env var = absolutely no change;
    //   normal startup is unchanged.
    // - The rotation runs only when the env token differs from the
    //   token stored in the SystemSettings marker row. The same
    //   token can never rotate twice, even if the env var is left
    //   in place. Setting a NEW token value deliberately re-runs
    //   the rotation (e.g. a future password change).
    // - New passwords come from TANAAD_MANAGER_PASSWORD /
    //   TANAAD_CASHIER_PASSWORD env vars only. There is no default
    //   or hardcoded password anywhere. If either is missing, too
    //   short, or both are equal, startup aborts BEFORE anything
    //   is changed, so existing logins and data stay intact until
    //   the env vars are fixed.
    // - Only the manager and cashier users' PasswordHash and
    //   TokenVersion change (TokenVersion++ revokes every token
    //   issued under the old passwords). No other user and no
    //   college data — students, payments, batches, anything — is
    //   touched. This is NOT the production reset and never wipes.
    // - If the manager or cashier user row is missing, startup
    //   aborts before any change rather than half-rotating.
    public static class PasswordRotation
    {
        public const string TokenEnvVar = "TANAAD_PASSWORD_ROTATION";
        public const string MarkerKey = "password-rotation-token";

        // Applies the rotation when a new token is present.
        // Returns true when a rotation was applied on this start.
        public static bool ApplyIfRequested(TanaadDbContext context)
        {
            var marker = context.SystemSettings
                .FirstOrDefault(s => s.Key == MarkerKey);
            var token = Environment.GetEnvironmentVariable(TokenEnvVar)?.Trim();

            if (string.IsNullOrEmpty(token))
                return false;
            if (marker != null && string.Equals(marker.Value, token, StringComparison.Ordinal))
                return false; // Already applied; never rotate twice.
            if (token.Length < 8)
                throw new InvalidOperationException(
                    TokenEnvVar + " is set but too short; refusing to run " +
                    "the password rotation. Nothing was changed.");

            // Validate credentials BEFORE changing anything. Aborting
            // here leaves every login and record intact.
            var managerPassword = Environment.GetEnvironmentVariable("TANAAD_MANAGER_PASSWORD");
            var cashierPassword = Environment.GetEnvironmentVariable("TANAAD_CASHIER_PASSWORD");
            if (string.IsNullOrWhiteSpace(managerPassword) || managerPassword.Length < 12)
                throw new InvalidOperationException(
                    "Password rotation aborted: TANAAD_MANAGER_PASSWORD must be " +
                    "set to at least 12 characters. Nothing was changed.");
            if (string.IsNullOrWhiteSpace(cashierPassword) || cashierPassword.Length < 12)
                throw new InvalidOperationException(
                    "Password rotation aborted: TANAAD_CASHIER_PASSWORD must be " +
                    "set to at least 12 characters. Nothing was changed.");
            if (managerPassword == cashierPassword)
                throw new InvalidOperationException(
                    "Password rotation aborted: TANAAD_MANAGER_PASSWORD and " +
                    "TANAAD_CASHIER_PASSWORD must be different. Nothing was changed.");

            var manager = context.Users
                .FirstOrDefault(u => u.Username.ToLower() == "manager");
            var cashier = context.Users
                .FirstOrDefault(u => u.Username.ToLower() == "cashier");
            if (manager == null || cashier == null)
                throw new InvalidOperationException(
                    "Password rotation aborted: manager and/or cashier user " +
                    "not found. Nothing was changed.");

            using var transaction = context.Database.BeginTransaction();

            manager.PasswordHash = PasswordHasher.Hash(managerPassword);
            manager.TokenVersion++;
            cashier.PasswordHash = PasswordHasher.Hash(cashierPassword);
            cashier.TokenVersion++;

            if (marker == null)
            {
                context.SystemSettings.Add(new SystemSetting
                {
                    Key = MarkerKey,
                    Value = token,
                    UpdatedAt = DateTime.UtcNow
                });
            }
            else
            {
                marker.Value = token;
                marker.UpdatedAt = DateTime.UtcNow;
            }

            context.SaveChanges();
            transaction.Commit();

            Console.WriteLine("[PasswordRotation] Applied. " +
                "Manager and cashier passwords rotated, existing " +
                "tokens revoked. No other data touched.");
            return true;
        }
    }
}
