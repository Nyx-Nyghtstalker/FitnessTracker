# Recipe import format

Meals > **Import recipe** takes a recipe as a plain text block. Paste it into the box, tap **Read it**, check the preview, then **Save recipe**. You can edit it afterwards like any other recipe.

## Asking Claude for a recipe

Copy everything in the box below into a chat with Claude, change the first line to what you want, and send it. Then copy Claude's answer (just the recipe block) into the app.

```text
Give me a recipe for: [WHAT YOU WANT, e.g. a high-protein chicken stir-fry for 4]

Write it in exactly this plain-text format, with nothing before or after it:

Recipe: <name>
Type: <dish, shake or add-on>
Style: <cuisine, e.g. Chinese>
Portions: <whole number>
Per portion: <calories> kcal, <protein> g protein, <carbs> g carbs, <fat> g fat

Ingredients:
- <amount> <unit> <ingredient>, <prep note>

Steps:
1. <step>

Notes:
- <optional tip>

Rules:
- Numbers are for ONE portion, worked out from USDA values for the ingredients.
- Put the amount first on each ingredient line (e.g. "1½ lb chicken thighs, cut up", "2 tbsp soy sauce", "3 bell peppers, sliced"). Use lb, oz, cup, tbsp, tsp, g, can, clove or no unit for whole items.
- Put anything after the ingredient's name behind a comma, so the shopping list can add up the same ingredient across recipes.
- Lines without an amount are fine for things like "Salt and pepper to taste".
- My daily targets: [YOUR CALORIE AND PROTEIN TARGETS, or delete this line].
```

## The format

```text
Recipe: name of the dish                     (required)
Type: dish | shake | add-on                  (optional, default dish)
Style: cuisine or a short tag                (optional)
Portions: 4                                  (whole number; if missing, 1)
Per portion: 520 kcal, 48 g protein, 46 g carbs, 15 g fat
                                             (kcal and protein required; carbs and fat optional)

Ingredients:
- one ingredient per line, amount first

Steps:
1. one step per line

Notes:
- optional, one per line
```

What the app is forgiving about:
- Labels can be upper or lower case, and some have other names: Name/Title, Servings/Serves, Method/Directions/Instructions, Cuisine.
- The numbers can come as one "Per portion:" line in any order ("protein 45 g, 480 calories") or as separate lines: `Calories: 480`, `Protein: 45 g`, `Carbs: 33 g`, `Fat: 12 g`.
- Bullets (`-`, `*`, `•`), step numbers (`1.`, `1)`, `Step 1:`), markdown bold and code fences are stripped.
- Ingredient amounts: `2`, `1.5`, `1 1/2`, `1½`, `½`, `3/4`, `2-3` (takes the first number). A size in brackets is skipped: `1 (15 oz) can black beans`.
- Add `(pantry)` to the end of an ingredient line to mark it as something you usually have. Spices, oils and sauces are marked automatically.

How ingredients reach the shopping list: the amount and unit are read from the start of the line, the name is everything up to the first comma. If the name and unit match an ingredient the built-in recipes use (e.g. "chicken thighs" in lb, "rice" in cups, "garlic" in cloves), they add up together. The store section is guessed from the name (chicken → Meat and fish, milk → Dairy and eggs, and so on).

The app does not work out the nutrition for imported recipes: it uses the numbers in the block. Built-in recipes use USDA numbers.

## One full example

<!-- example -->
```text
Recipe: Sheet-pan chicken fajitas
Type: dish
Style: Mexican
Portions: 4
Per portion: 520 kcal, 48 g protein, 46 g carbs, 15 g fat

Ingredients:
- 2 lb chicken breast, sliced thin
- 3 bell peppers, sliced
- 1 onion, sliced
- 2 tbsp vegetable oil
- 2 tsp chili powder
- 1 tsp ground cumin
- 1 tsp garlic powder
- 8 small flour tortillas
- 2 limes, cut in wedges
- Salt and pepper to taste

Steps:
1. Heat the oven to 425°F.
2. Toss the chicken, peppers and onion with the oil, spices, salt and pepper on a sheet pan.
3. Spread out in one layer and roast for 20–25 minutes, until the chicken is cooked through.
4. Warm the tortillas, fill with the chicken and vegetables, and squeeze lime over.

Notes:
- Keeps 4 days in the fridge. Reheat the filling and warm fresh tortillas.
- For fewer carbs, have it over lettuce instead of tortillas.
```
