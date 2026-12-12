/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */

/**
 * Parses a cell value such as `["a", "b"]` into an array.
 * @param {string} value The cell value
 * @returns {Array|undefined} The array, or undefined if the value is not a JSON array
 */
export function parseList(value) {
  if (!value.startsWith('[') || !value.endsWith(']')) {
    return undefined;
  }
  try {
    return JSON.parse(value);
  } catch {
    // text in square brackets, such as a CSS attribute selector
    return undefined;
  }
}
