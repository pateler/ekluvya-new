import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import User from "../models/User.js";

// the Google strategy is registered only when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET
// are set. passport-oauth2 throws at construction without a client id, which stopped the whole API from
// booting in any environment without Google credentials (local dev, tests). routes/authRoutes.js
// answers 503 on the Google routes while this is false.
export const googleAuthConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

if (googleAuthConfigured()) passport.use(
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL,
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        console.log("Google Strategy - Profile received:", {
          id: profile.id,
          displayName: profile.displayName,
          emails: profile.emails?.[0]?.value,
        });

        // Return the profile to be handled by the callback
        return done(null, profile);
      } catch (error) {
        console.error("Google Strategy Error:", error);
        return done(error, null);
      }
    },
  ),
);

// Serialize user - store user ID in session
passport.serializeUser((user, done) => {
  console.log("Serializing user:", user.id || user);
  done(null, user.id || user);
});

// Deserialize user - retrieve user from database
passport.deserializeUser(async (id, done) => {
  try {
    console.log("Deserializing user:", id);
    // If it's a MongoDB ObjectId, try to find the user
    if (typeof id === "string" && id.match(/^[0-9a-fA-F]{24}$/)) {
      const user = await User.findById(id).select("-password");
      if (user) {
        return done(null, user);
      }
    }
    // Otherwise, return the ID as is
    done(null, { id: id });
  } catch (error) {
    console.error("Deserialize error:", error);
    done(error, null);
  }
});

export default passport;
