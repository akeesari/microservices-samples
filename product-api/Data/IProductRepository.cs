using productapi.Models;

namespace productapi.Data;

// Everything the API needs from its product store. The controller only
// talks to this interface, so the storage can change without touching it.
public interface IProductRepository
{
    IReadOnlyList<Product> GetAll();
    Product? GetById(int id);
    bool SkuExists(string sku, int? exceptId = null);
    Product Add(ProductInput input);
    bool Update(int id, ProductInput input);
    bool Delete(int id);
}
