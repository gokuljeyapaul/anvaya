# Where cities are

`cities.json` tells a letter how far it has to go. It holds 6,866 cities in 244 countries and territories: their names, where they are and their time zones. It is read inside Anvaya, so no outside service ever learns where a family lives.

## Source and licence

The data comes from [GeoNames](https://www.geonames.org/), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoNames doesn't endorse Anvaya. We changed it, as described below.

It was copied out of two npm packages that carry GeoNames data. Neither is a dependency, and no code of theirs was run.

| Package                         | Used for                                                                    | SHA-256 of the package                                             |
| ------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `@gadicc/geonames-cities` 1.0.1 | Names, places and time zones, from the GeoNames `cities15000` of 2026-11-10 | `6471038b2903eab52706a203e8120b35aab9e87923e188e29ad4db24aab1a8c8` |
| `i18n-cities` 1.3.0             | How many live there, and names in seven European languages                  | `9aa861bd17ba7f710153a6d227d3964c43869e2123deda31db829cbfa171af05` |

## What was kept

- Cities of 100,000 people or more. In and around India, 50,000 or more. At least three in every country that has three.
- Each city's names in GeoNames, and in German, Spanish, French, Catalan, Italian, Portuguese and Dutch. In and around India, also the other names GeoNames knows in Latin letters, such as Bangalore for Bengaluru.
- Names in lower case without accents, and places to two decimals, which is about a kilometre.
- The middle of each country, which is the middle of all its places of 15,000 people or more.

## Format

One line for each country, with parts between `|`. The first part is `time zone;latitude;longitude`, for the country as a whole. Each other part is `name,other name;latitude;longitude`, the biggest city first, with a time zone at the end when it isn't the country's.

## Making it again

```sh
npm pack @gadicc/geonames-cities@1.0.1 i18n-cities@1.3.0
# Unpack each into a folder of its own, then:
node scripts/make-cities.js <first folder>/package <second folder>/package
```
