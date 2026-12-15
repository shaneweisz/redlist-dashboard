import { describe, expect, it } from "vitest";
import { formatLicense, gbifImageCredit, inatPhotoPageUrl } from "../image-credit";

describe("formatLicense", () => {
  it("shortens a CC licence URL", () => {
    expect(formatLicense("http://creativecommons.org/licenses/by-nc/4.0/legalcode")).toBe("CC BY-NC 4.0");
  });
  it("names CC0", () => {
    expect(formatLicense("http://creativecommons.org/publicdomain/zero/1.0/legalcode")).toBe("CC0");
  });
  it("passes anything else through", () => {
    expect(formatLicense("All rights reserved")).toBe("All rights reserved");
  });
});

describe("gbifImageCredit", () => {
  it("names the creator and the licence", () => {
    expect(gbifImageCredit({ creator: "A. Botanist", license: "http://creativecommons.org/licenses/by/4.0/" })).toBe("© A. Botanist · CC BY 4.0");
  });
  it("falls back to the rights holder when there's no creator", () => {
    expect(gbifImageCredit({ rightsHolder: "Natural History Museum", license: "http://creativecommons.org/licenses/by/4.0/" })).toBe("© Natural History Museum · CC BY 4.0");
  });
  it("keeps the licence alone when no one is named", () => {
    expect(gbifImageCredit({ license: "http://creativecommons.org/publicdomain/zero/1.0/" })).toBe("CC0");
  });
  it("is null when the record carries nothing", () => {
    expect(gbifImageCredit({})).toBeNull();
  });
});

describe("inatPhotoPageUrl", () => {
  it("links a photo on iNaturalist's hosts to its page", () => {
    expect(inatPhotoPageUrl("https://inaturalist-open-data.s3.amazonaws.com/photos/12345/medium.jpg"))
      .toBe("https://www.inaturalist.org/photos/12345");
    expect(inatPhotoPageUrl("https://static.inaturalist.org/photos/678/square.jpeg?1600000000"))
      .toBe("https://www.inaturalist.org/photos/678");
  });

  it("is null for photos from elsewhere, or no photo", () => {
    expect(inatPhotoPageUrl("https://upload.wikimedia.org/photos/1/medium.jpg")).toBeNull();
    expect(inatPhotoPageUrl("https://static.inaturalist.org/attachments/users/icons/1/thumb.jpg")).toBeNull();
    expect(inatPhotoPageUrl("not a url")).toBeNull();
    expect(inatPhotoPageUrl(null)).toBeNull();
  });
});
