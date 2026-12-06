# CAPSIM Local Implementation

Node.js / Express backend with two basic browser clients. The student API follows the instructor's Client App API Standard (`/v1/`); faculty routes follow the group's API documentation (`/api/v1/faculty/`).

## Run locally

1. Install Node.js 22 and Docker Desktop.
2. Run `npm install` to create `package-lock.json`.
3. Run `npm test` to check the API integration.
4. Run `docker compose up --build` and open http://localhost:3000.
5. Stop with `docker compose down`.

Demo student: `student` / `student123`. Demo faculty: `faculty` / `faculty123`.

## Run from GitHub

Set `compose.github.yaml` to your actual public repository URL and branch, then run `docker compose -f compose.github.yaml up --build`.

## Prototype limitations

In-memory data resets on restart; local demo credentials and student IDs are not production authentication. Instructor scenario = faculty project; instructor question = faculty scenario. The first question request uses IDs 0 and 0. An attempt is allocated when the student scenario detail is requested. First-listed answer scores 100; other answers score 0. The result image is base64 SVG. The student standard does not include resources, gadgets or inbox endpoints; faculty can manage these, but the student browser only follows question branching. See implementation guide for details.
