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

import { expect } from '@open-wc/testing';
import { parseList } from '../../src/extension/utils/list.js';

describe('Test list utils', () => {
  it('parses a JSON array', () => {
    expect(parseList('["a","b"]')).to.deep.equal(['a', 'b']);
    expect(parseList('[]')).to.deep.equal([]);
  });

  it('returns undefined for text in square brackets', () => {
    expect(parseList('[data-foo="bar"]')).to.equal(undefined);
    expect(parseList('[data-site-section*="Campaign"]')).to.equal(undefined);
    expect(parseList('[a] and [b]')).to.equal(undefined);
  });

  it('returns undefined for values without surrounding brackets', () => {
    expect(parseList('plain')).to.equal(undefined);
    expect(parseList('[open')).to.equal(undefined);
    expect(parseList('close]')).to.equal(undefined);
  });
});
