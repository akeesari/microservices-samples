using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using productapi.Data;
using productapi.Models;

namespace productapi.Controllers;

[ApiController]
[Route("products")]
public class ProductsController(IProductRepository repository) : ControllerBase
{
    // GET /products
    [HttpGet]
    public IReadOnlyList<Product> GetAll() => repository.GetAll();

    // GET /products/1
    [HttpGet("{id:int}")]
    public ActionResult<Product> GetById(int id)
    {
        var product = repository.GetById(id);
        return product is null ? NotFound() : product;
    }

    // Reading the catalog is public; changing it needs the "admin" role (Chapter-16).
    // The CatalogAdmin policy is defined in Program.cs.

    // POST /products
    [HttpPost]
    [Authorize(Policy = "CatalogAdmin")]
    public ActionResult<Product> Create(ProductInput input)
    {
        if (repository.SkuExists(input.Sku))
        {
            return Problem(title: $"A product with SKU '{input.Sku}' already exists.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var product = repository.Add(input);
        return CreatedAtAction(nameof(GetById), new { id = product.Id }, product);
    }

    // PUT /products/1
    [HttpPut("{id:int}")]
    [Authorize(Policy = "CatalogAdmin")]
    public IActionResult Update(int id, ProductInput input)
    {
        if (repository.GetById(id) is null)
        {
            return NotFound();
        }

        if (repository.SkuExists(input.Sku, exceptId: id))
        {
            return Problem(title: $"A product with SKU '{input.Sku}' already exists.",
                statusCode: StatusCodes.Status409Conflict);
        }

        repository.Update(id, input);
        return NoContent();
    }

    // DELETE /products/1
    [HttpDelete("{id:int}")]
    [Authorize(Policy = "CatalogAdmin")]
    public IActionResult Delete(int id)
    {
        return repository.Delete(id) ? NoContent() : NotFound();
    }
}
