import * as cheerio from "cheerio";

async function printSecretMessage(url) {
    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`Failed to fetch document: ${response.status}`);
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const points = [];

    let maxX = 0;
    let maxY = 0;

    // Find table rows
    $("table tr").each((_, row) => {
        const cells = $(row)
            .find("td, th")
            .map((_, cell) => $(cell).text().trim())
            .get();

        // Skip header
        if (
            cells.length >= 3 &&
            cells[0] !== "x-coordinate"
        ) {
            const x = Number(cells[0]);
            const character = cells[1];
            const y = Number(cells[2]);

            if (
                Number.isInteger(x) &&
                Number.isInteger(y) &&
                character.length > 0
            ) {
                points.push({ x, y, character });

                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
        }
    });

    if (points.length === 0) {
        throw new Error("No coordinate data found in the document.");
    }

    // Create grid filled with spaces
    const grid = Array.from(
        { length: maxY + 1 },
        () => Array(maxX + 1).fill(" ")
    );

    // Put characters at their coordinates
    for (const { x, y, character } of points) {
        grid[y][x] = character;
    }

    // Print grid
    for (const row of grid) {
        console.log(row.join(""));
    }
}

printSecretMessage(
    "https://docs.google.com/document/d/e/2PACX-1vSvM5gDlNvt7npYHhp_XfsJvuntUhq184By5xO_pA4b_gCWeXb6dM6ZxwN8rE6S4ghUsCj2VKR21oEP/pub"
).catch(console.error);