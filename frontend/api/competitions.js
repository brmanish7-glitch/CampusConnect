
const {
  cert,
  getApps,
  initializeApp,
} = require("firebase-admin/app");

const {
  getAuth,
} = require("firebase-admin/auth");

function cleanEnvValue(value) {
  if (!value) return "";

  let cleaned = String(value).trim();

  if (
    cleaned.startsWith('"') &&
    cleaned.endsWith('"')
  ) {
    cleaned = cleaned.slice(1, -1);
  }

  if (
    cleaned.startsWith("'") &&
    cleaned.endsWith("'")
  ) {
    cleaned = cleaned.slice(1, -1);
  }

  return cleaned.trim();
}

function getFirebaseAdminApp() {
  if (getApps().length > 0) {
    return getApps()[0];
  }

  const projectId = cleanEnvValue(
    process.env.FIREBASE_PROJECT_ID
  );

  const clientEmail = cleanEnvValue(
    process.env.FIREBASE_CLIENT_EMAIL
  );

  const privateKey = cleanEnvValue(
    process.env.FIREBASE_PRIVATE_KEY
  ).replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin environment variables are missing."
    );
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey,
    }),
  });
}

function sendJson(response, statusCode, data) {
  return response.status(statusCode).json(data);
}

function setCompetitionCors(request, response) {
  const allowedOrigins = [
    "https://campus-connect28.web.app",
    "http://localhost:5173",
  ];

  const origin = request.headers.origin;

  if (allowedOrigins.includes(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
  }

  response.setHeader("Vary", "Origin");
  response.setHeader(
    "Access-Control-Allow-Methods",
    "GET, OPTIONS"
  );
  response.setHeader(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept"
  );
  response.setHeader("Access-Control-Max-Age", "86400");
}


module.exports = async function handler(request, response) {
  setCompetitionCors(request, response);

  if (request.method === "OPTIONS") {
    return response.status(204).end();
  }

  if (request.method !== "GET") {
    return sendJson(response, 405, {
      success: false,
      error: "Method not allowed.",
    });
  }

  try {
    const authorization =
      request.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
      return sendJson(response, 401, {
        success: false,
        error: "Authentication required.",
      });
    }

    const idToken = authorization
      .substring("Bearer ".length)
      .trim();

    if (!idToken) {
      return sendJson(response, 401, {
        success: false,
        error: "Authentication token is missing.",
      });
    }

    const firebaseApp = getFirebaseAdminApp();

    const decodedToken = await getAuth(
      firebaseApp
    ).verifyIdToken(idToken);

    if (!decodedToken.email_verified) {
      return sendJson(response, 403, {
        success: false,
        error: "Please verify your college email first.",
      });
    }

    const email = String(
      decodedToken.email || ""
    ).toLowerCase();

    if (!email.endsWith("@citchennai.net")) {
      return sendJson(response, 403, {
        success: false,
        error: "Only CIT college accounts are allowed.",
      });
    }

    const appsScriptUrl = cleanEnvValue(
      process.env.COMPETITION_APPS_SCRIPT_URL
    );

    const apiSecret = cleanEnvValue(
      process.env.CAMPUSCONNECT_API_SECRET
    );

    if (!appsScriptUrl || !apiSecret) {
      throw new Error(
        "Competition API environment variables are missing."
      );
    }

    const upstreamResponse = await fetch(
      appsScriptUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          secret: apiSecret,
        }),
        redirect: "follow",
      }
    );

    if (!upstreamResponse.ok) {
      throw new Error(
        "Google Apps Script request failed."
      );
    }

    const data = await upstreamResponse.json();

    if (!data.success) {
      throw new Error(
        "Google Apps Script could not return competition data."
      );
    }

    return sendJson(response, 200, data);

  } catch (error) {
    console.error(
      "Competition API error:",
      error.message
    );

    return sendJson(response, 500, {
      success: false,
      error: "Unable to retrieve competition data.",
    });
  }
};
